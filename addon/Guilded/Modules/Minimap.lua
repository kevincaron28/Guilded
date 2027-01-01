-- Minimap button and the Guilded tools window.
--
-- Each rank sees only what it can use:
--   officers: Raid, EPGP, Loot, Me, Standings, Dungeons, Tools
--   members:  Me, Standings, Tools (officer-only tools hidden)
-- Rank is re-checked every time the window opens, so a promotion shows up
-- without a reload.
--
-- One shared Player box sits at the top. Targeting a player fills it in
-- automatically, Me / Group... fill it on demand (Group... lists your
-- raid/party, or online guildmates when solo). Every button runs the
-- matching /guilded command, so permissions and validation stay in one place.
--
-- Deliberately avoided: dropdown-menu APIs, hooks into Blizzard's
-- right-click unit menus, and StaticPopup dialogs - the usual ways an addon
-- taints Blizzard UI and triggers "blocked from an action" popups.
-- Everything is created inside pcall so a UI problem can never break the
-- core addon.
local addonName, ns = ...
ns = ns or {}

local ICON = "Interface\\AddOns\\Guilded\\Media\\GuildedLogo"
-- Lower-right of the minimap (9.0.1): the old default, 220 degrees, sat under the game's own round
-- buttons (mail, group finder) at the lower left on the Forever client.
local DEFAULT_ANGLE = math.rad(315)
local OLD_DEFAULT_ANGLE = math.rad(220)
local RADIUS_PAD = 5
local PANEL_WIDTH = 790
-- 9.6.10: the gold frame's side band is wider too; the window grows by RIGHT_PAD so the page keeps its width and the
-- long-page scroll bar stays clear of the band.
local RIGHT_PAD = (ns.skin and ns.skin.frame) and 4 or 0
PANEL_WIDTH = PANEL_WIDTH + RIGHT_PAD
-- 600 (5.0, was 540): room for the Scores page and officer controls.
local PANEL_HEIGHT = 600
-- 9.6.10: Guilded's own gold frame (Skin.lua) sits a little lower than the old backdrop's edge; everything at the top of the
-- page moves down by TOP_PAD so the section row no longer sits on the band, and the window grows by as much.
local TOP_PAD = (ns.skin and ns.skin.frame) and 4 or 0
PANEL_HEIGHT = PANEL_HEIGHT + TOP_PAD
-- A sidebar of tabs on the left (grouped, like most modern addons), the page on the right.
local SIDEBAR_WIDTH = 160
local CONTENT_X = SIDEBAR_WIDTH + 26
-- 576: what a scrolled page really shows (the scroll frame ends 28 px from the right edge); 582 ran 6 px under it and cut text off.
local PAGE_WIDTH = PANEL_WIDTH - CONTENT_X - 28 - RIGHT_PAD
-- Only Onyxia's Lair needs an attunement (the Drakefire Amulet); Barrow Deeps and Hyjal Summit have none (Blizzard, 20 October 2026).
local ATTUNEMENT_PRESETS = { "Onyxia's Lair" }

local button, panel

-- Player-facing text goes through ns.L (Locale.lua) for English/French.
local function L(text) return ns.L and ns.L(text) or text end
local built = false
local ui = { tabs = {}, officerOnly = {}, currentTab = nil, scope = "main" }
-- Read-only view of the window state, for tests (tests/lua/window.test.ts).
ns.windowState = function() return ui end
-- True while the officer looks at the page that lists the answers and rolls (Council.lua).
ns.lootPageShown = function()
  local tab, main = ui.tabs[ui.currentTab or 0], _G.GuildedPanel
  return tab ~= nil and tab.name == "Council" and main ~= nil and main.IsShown ~= nil and main:IsShown() == true
end

local function settings()
  return ns.getSettings and ns.getSettings()
end

-- ---------------------------------------------------------------------
-- Small widget helpers
-- ---------------------------------------------------------------------

local placedParents = {}
local function at(widget, parent, x, y)
  widget:ClearAllPoints()
  widget:SetPoint("TOPLEFT", parent, "TOPLEFT", x, y)
  -- Remembered for settleRows below (plain frames only; the window's own header and rows of a list move by themselves).
  if type(parent) == "table" then
    local placed = rawget(parent, "guildedPlaced")
    if not placed then
      placed = { of = {} }; parent.guildedPlaced = placed
      if parent ~= panel then placedParents[#placedParents + 1] = parent end
    end
    -- Placed again (the player field on every page change): the same entry, not one more each time.
    local entry = placed.of[widget]
    if not entry then entry = { widget = widget }; placed.of[widget] = entry; placed[#placed + 1] = entry end
    entry.x, entry.y, entry.home = x, y, nil
  end
  return widget
end

-- Room around a button label (the button art has borders).
local BUTTON_PADDING = 20

-- (24 Dec 2026) Pages are laid out with fixed places that fit English, and a longer translation widens its button (newButton), so
-- in French, German and Spanish buttons ran over the next one ("Ouvrir les encheres" under "Fermer maintenant"). Once a page
-- is built, whatever stands right of a button on the same line starts after that button ends. Nothing moves in a line that fits.
-- (31 Dec 2026, game check of 10.4.0) At any window size but 100% the game gives a place back a hair off (113.99999 for 114): the
-- places were compared exactly, so nothing moved at 90% and the buttons lay on each other. Compared loosely now. The letters are
-- also wider in a small window: the buttons are measured again and the lines settled again when the size changes (settlePages).
local ROW_GAP = 4
local settled, ownButtons, relays = {}, setmetatable({}, { __mode = "k" }), {}
local function near(a, b) return type(a) == "number" and type(b) == "number" and math.abs(a - b) < 0.6 end
local function settleRows(parent)
  local placed = type(parent) == "table" and rawget(parent, "guildedPlaced")
  if not placed then return 0 end
  settled[parent] = true
  local function kind(widget) return widget.GetObjectType and widget:GetObjectType() end
  local lines, moved = {}, 0
  for _, entry in ipairs(placed) do
    local ok, point, relative, _, x, y = pcall(function() return entry.widget:GetPoint(1) end)
    -- Placed again since (anchored to a neighbour, or moved by its page): not ours to touch.
    if ok and point == "TOPLEFT" and relative == parent and near(x, entry.x) and near(y, entry.y) then
      entry.home = entry.home or entry.x
      local line
      for _, other in ipairs(lines) do if math.abs(other.y - entry.y) <= 7 then line = other; break end end
      if not line then line = { y = entry.y }; lines[#lines + 1] = line end
      line[#line + 1] = entry
    end
  end
  for _, line in ipairs(lines) do
    table.sort(line, function(a, b) return a.home < b.home end)
    local gap = ROW_GAP
    local function lay()
      local last
      for i, entry in ipairs(line) do
        local left = line[i - 1]
        entry.to = entry.home
        if left and entry.home > left.home then
          local sort, width = kind(left.widget)
          if sort == "Button" then width = left.widget.GetWidth and left.widget:GetWidth()
          elseif sort == "FontString" and (kind(entry.widget) == "EditBox" or kind(entry.widget) == "Button") then
            -- A label in front of a box or a button ("Nom du raid"): what it needs, not what it was given.
            width = left.widget.GetStringWidth and left.widget:GetStringWidth()
          elseif sort == "EditBox" and left.to > left.home then width = left.widget.GetWidth and left.widget:GetWidth() end
          if type(width) == "number" and entry.to < left.to + width + gap - 2 then
            -- An input box draws its left border 5 px outside itself.
            entry.to = math.ceil(left.to + width + gap + (kind(entry.widget) == "EditBox" and 5 or 0))
          end
        end
        if entry.to > entry.home and kind(entry.widget) == "Button" then
          local wide = entry.widget.GetWidth and entry.widget:GetWidth()
          last = type(wide) == "number" and entry.to + wide or last
        end
      end
      return last
    end
    local ends = lay()
    if ends and ends > PAGE_WIDTH then
      -- Four long words in one row: the buttons give up some of the room around their words, first half of it, then nearly all.
      gap = 3
      for _, keep in ipairs({ 0.6, 0.3, 0 }) do
        for _, entry in ipairs(line) do
          local label = rawget(entry.widget, "guildedWidth") and entry.widget.GetFontString and entry.widget:GetFontString()
          local needed = label and label.GetStringWidth and label:GetStringWidth()
          local wide = entry.widget.GetWidth and entry.widget:GetWidth()
          if type(needed) == "number" and type(wide) == "number" and wide > needed + 10 then
            wide = math.ceil(needed + 10 + (wide - needed - 10) * keep)
            entry.widget:SetWidth(wide); entry.widget.guildedFitted = wide
          end
        end
        if (lay() or 0) <= PAGE_WIDTH then break end
      end
    end
    -- A button at the right edge ("Scan group") that grew with its words grows to the left, inside the page.
    local tail = line[#line]
    local tailWide = kind(tail.widget) == "Button" and tail.widget.GetWidth and tail.widget:GetWidth()
    if type(tailWide) == "number" and tail.to == tail.home and tail.to + tailWide > PAGE_WIDTH + 4 and tail.home + (rawget(tail.widget, "guildedWidth") or tailWide) <= PAGE_WIDTH then
      tail.to = math.floor(PAGE_WIDTH - tailWide)
    end
    for _, entry in ipairs(line) do
      if not near(entry.to, entry.x) then
        entry.x = entry.to
        entry.widget:ClearAllPoints()
        entry.widget:SetPoint("TOPLEFT", parent, "TOPLEFT", entry.x, entry.y)
        moved = moved + 1
      end
    end
  end
  return moved
end

-- The button's width: the layout's, or more where its text needs it (never less than a page gave it since).
local function fitButton(b)
  local label = b.GetFontString and b:GetFontString()
  local needed = label and label.GetStringWidth and label:GetStringWidth()
  if type(needed) ~= "number" then return end
  local wanted = math.max(rawget(b, "guildedWidth") or 0, math.ceil(needed + BUTTON_PADDING))
  local now, last = b:GetWidth(), rawget(b, "guildedFitted")
  -- A width set by the page after newButton stays (a list row's own columns).
  if last and near(now, last) and not near(now, wanted) then b:SetWidth(wanted); b.guildedFitted = wanted end
end

-- After the window's size changed: the letters have another width now.
local function settlePages()
  for b in pairs(ownButtons) do fitButton(b) end
  for parent in pairs(settled) do settleRows(parent) end
  for _, relay in ipairs(relays) do relay() end
end

local function newButton(parent, text, width, onClick, height)
  local b = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate"))
  b:SetWidth(width or 110)
  b:SetHeight(height or 22)
  b:SetText(L(text))
  -- A translation longer than the layout's width widens the button instead of being cut off
  -- ("Partager mon registre comme classement" in French).
  b.guildedWidth, b.guildedFitted = width or 110, width or 110
  ownButtons[b] = true
  fitButton(b)
  if onClick then b:SetScript("OnClick", onClick) end
  return b
end

-- (10 Dec 2026, owner: "the UI seems very basic, I love the WoW Forever native look") Navigation in the game's own style:
-- flat rows with a gold wash and a gold marker for the open page, instead of a stack of red panel buttons. "side" is a
-- sidebar row (marker on the left, optional icon), "tab" a section tab at the top of a page (marker underneath).
local NAV_ICONS = {
  Home = "Interface\\Icons\\INV_Misc_Book_09", Guild = "Interface\\Icons\\INV_Shirt_GuildTabard_01",
  Layer = "Interface\\Icons\\Spell_Arcane_Blink", Dungeons = "Interface\\Icons\\INV_Misc_Key_03",
  Crafting = "Interface\\Icons\\Trade_BlackSmithing", Raids = "Interface\\Icons\\INV_Misc_Head_Dragon_01",
  Officer = "Interface\\Icons\\Ability_Warrior_BattleShout", Settings = "Interface\\Icons\\INV_Misc_Gear_01",
}
-- 9.6.10: Guilded's own painted sidebar icons (Media/UI/NavIcons.tga, 4 x 2 cells of 64 px, original art) replace the game
-- icons when the skin is loaded.
if ns.skin and ns.skin.path then
  local cells = { "Home", "Guild", "Layer", "Dungeons", "Crafting", "Raids", "Officer", "Settings" }
  for i, group in ipairs(cells) do
    local col, row = (i - 1) % 4, math.floor((i - 1) / 4)
    NAV_ICONS[group] = { ns.skin.path("NavIcons"), col / 4, (col + 1) / 4, row / 2, (row + 1) / 2 }
  end
end
local function skinNav(b, kind, icon)
  if not b or b.guildedSkin or not b.CreateTexture then return b end
  b.guildedSkin = kind
  for _, key in ipairs({ "Left", "Middle", "Right" }) do
    local t = b[key]; if t and t.Hide then t:Hide(); if t.SetAlpha then t:SetAlpha(0) end end
  end
  for _, name in ipairs({ "GetNormalTexture", "GetPushedTexture", "GetDisabledTexture" }) do
    local ok, t = pcall(function() return b[name] and b[name](b) end)
    if ok and t and t.SetAlpha then t:SetAlpha(0) end
  end
  -- A navigation row is not a panel button: the button look (Skin.lua) stays hidden.
  for _, parts in ipairs({ rawget(b, "guildedSkinParts") or {}, rawget(b, "guildedSkinGlow") or {} }) do
    for _, t in ipairs(parts) do if t.SetAlpha then t:SetAlpha(0) end; if t.Hide then t:Hide() end end
  end
  -- 9.6.10: Guilded's own art (Media/UI/Nav.tga): a gold wash with a gem marker for the open row, a soft wash on hover.
  local skin = ns.skin
  local back = b:CreateTexture(nil, "BACKGROUND")
  back:SetAllPoints()
  if back.SetColorTexture then back:SetColorTexture(1, 1, 1, kind == "side" and 0.02 or 0.03) end
  local wash = skin and skin.navTexture and skin.navTexture(b, kind, false, "BORDER")
  local marker = b:CreateTexture(nil, "ARTWORK")
  if wash then
    wash:SetAllPoints()
    marker:SetSize(1, 1) -- the marker is part of the art
  else
    wash = b:CreateTexture(nil, "BORDER")
    wash:SetAllPoints()
    if wash.SetColorTexture then wash:SetColorTexture(0.85, 0.62, 0.12, 0.22) end
    if kind == "side" then
      marker:SetPoint("TOPLEFT", b, "TOPLEFT", 0, 0); marker:SetPoint("BOTTOMLEFT", b, "BOTTOMLEFT", 0, 0); marker:SetWidth(3)
    else
      marker:SetPoint("BOTTOMLEFT", b, "BOTTOMLEFT", 2, 0); marker:SetPoint("BOTTOMRIGHT", b, "BOTTOMRIGHT", -2, 0); marker:SetHeight(2)
    end
    if marker.SetColorTexture then marker:SetColorTexture(1, 0.82, 0, 1) end
  end
  wash:Hide()
  marker:Hide()
  local hover = skin and skin.navTexture and skin.navTexture(b, kind, true, "HIGHLIGHT")
  if hover then
    hover:SetAllPoints()
    if hover.SetBlendMode then hover:SetBlendMode("ADD") end
  else
    pcall(b.SetHighlightTexture, b, "Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
  end
  if b.SetNormalFontObject and GameFontNormal then
    b:SetNormalFontObject(GameFontNormal)
    if GameFontHighlight then b:SetHighlightFontObject(GameFontHighlight) end
    if GameFontDisable and b.SetDisabledFontObject then b:SetDisabledFontObject(GameFontDisable) end
  end
  local label = b.GetFontString and b:GetFontString()
  if kind == "side" and label and label.ClearAllPoints then
    label:ClearAllPoints(); label:SetPoint("LEFT", b, "LEFT", icon and 34 or 14, 0)
    if label.SetJustifyH then label:SetJustifyH("LEFT") end
  end
  if icon then
    -- The icon sits in a small gold frame, like a spell button.
    local art = b:CreateTexture(nil, "ARTWORK")
    if type(icon) == "table" then
      art:SetSize(20, 20); art:SetPoint("LEFT", b, "LEFT", 9, 0); art:SetTexture(icon[1])
      if art.SetTexCoord then art:SetTexCoord(icon[2], icon[3], icon[4], icon[5]) end
    else
      art:SetSize(18, 18); art:SetPoint("LEFT", b, "LEFT", 10, 0); art:SetTexture(icon)
      if art.SetTexCoord and not tostring(icon):find("AddOns") then art:SetTexCoord(0.08, 0.92, 0.08, 0.92) end
    end
    b.navIcon = art
  end
  -- The open page: LockHighlight / UnlockHighlight keep their meaning for the callers.
  b.LockHighlight = function(self)
    wash:Show(); marker:Show()
    if self.SetNormalFontObject and GameFontHighlight then self:SetNormalFontObject(GameFontHighlight) end
  end
  b.UnlockHighlight = function(self)
    wash:Hide(); marker:Hide()
    if self.SetNormalFontObject and GameFontNormal then self:SetNormalFontObject(GameFontNormal) end
  end
  return b
end

-- string.upper leaves accented letters lowercase, so a French heading such as Systeme would keep a small accented e; French headings need their capitals.
-- German (a o u umlauts) and Spanish (a e i o u acute, n tilde) headings too (7.4).
local ACCENT_CAPITALS = { ["\195\160"] = "\195\128", ["\195\162"] = "\195\130", ["\195\167"] = "\195\135", ["\195\168"] = "\195\136",
  ["\195\169"] = "\195\137", ["\195\170"] = "\195\138", ["\195\174"] = "\195\142", ["\195\180"] = "\195\148", ["\195\187"] = "\195\155",
  ["\195\164"] = "\195\132", ["\195\182"] = "\195\150", ["\195\188"] = "\195\156", ["\195\161"] = "\195\129", ["\195\173"] = "\195\141",
  ["\195\179"] = "\195\147", ["\195\186"] = "\195\154", ["\195\177"] = "\195\145" }
local function upperText(text)
  return (string.gsub(string.upper(text), "\195[\160-\191]", function(letter) return ACCENT_CAPITALS[letter] or letter end))
end

-- A tick box with a label on its right.
local function newCheck(parent, text)
  local box = ns.skinned("check", CreateFrame("CheckButton", nil, parent, "UICheckButtonTemplate"))
  box:SetWidth(24)
  box:SetHeight(24)
  local label = box:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  label:SetPoint("LEFT", box, "RIGHT", 2, 0)
  label:SetText(L(text))
  box.label = label
  return box
end

-- A hover tooltip that says what a button does.
local function tip(widget, text)
  if not (widget and widget.SetScript and text) then return widget end
  local function show(self)
    if not GameTooltip then return end
    GameTooltip:SetOwner(self, "ANCHOR_TOP")
    local shown = type(text) == "function" and text() or text
    if type(shown) ~= "string" or shown == "" then return end
    GameTooltip:AddLine(L(shown), 1, 1, 1, true)
    GameTooltip:Show()
  end
  if widget.HookScript then widget:HookScript("OnEnter", show) else widget:SetScript("OnEnter", show) end
  local function hide() if GameTooltip then GameTooltip:Hide() end end
  if widget.HookScript then widget:HookScript("OnLeave", hide) else widget:SetScript("OnLeave", hide) end
  return widget
end

-- Hidden entirely for members (not just greyed out).
local function officerOnly(widget)
  table.insert(ui.officerOnly, widget)
  return widget
end

-- Widgets that belong to an optional module (/guilded modules): shown only while
-- it is on (and, with officer = true, only to officers).
local function forModule(key, widget, officer)
  ui.moduleWidgets = ui.moduleWidgets or {}
  table.insert(ui.moduleWidgets, { key = key, widget = widget, officer = officer })
  return widget
end

local function moduleOn(key)
  return not ns.moduleActive or ns.moduleActive(key)
end

-- Every "Item" box: shift-clicking an item fills whichever of them has focus.
local itemBoxes = {}
local function itemBox(box) table.insert(itemBoxes, box) return box end

local function newEdit(parent, width, numeric)
  local e = ns.skinned("editBox", CreateFrame("EditBox", nil, parent, "InputBoxTemplate"))
  e:SetWidth(width)
  e:SetHeight(20)
  e:SetAutoFocus(false)
  if numeric then e:SetNumeric(true) end
  e:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  e:SetScript("OnEnterPressed", function(self) self:ClearFocus() end)
  return e
end

-- A light grey hint inside an empty box, gone once something is typed or the box has focus.
local function placeholder(box, text)
  local hint = box:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  hint:SetPoint("LEFT", box, "LEFT", 6, 0)
  hint:SetPoint("RIGHT", box, "RIGHT", -4, 0) -- cut at the end of its box, never over the button beside it
  if hint.SetJustifyH then hint:SetJustifyH("LEFT") end
  if hint.SetWordWrap then hint:SetWordWrap(false) end
  hint:SetText(L(text))
  local function update(self)
    local empty = (self:GetText() or "") == ""
    if empty and not (self.HasFocus and self:HasFocus()) then hint:Show() else hint:Hide() end
  end
  local function chain(name, extra)
    local old = box:GetScript(name)
    box:SetScript(name, function(self, ...) if old then old(self, ...) end extra(self) end)
  end
  chain("OnTextChanged", update)
  chain("OnEditFocusGained", function() hint:Hide() end)
  chain("OnEditFocusLost", update)
  update(box)
  box.placeholder = hint
  return box
end

-- Scroll pages whose content can be taller than their viewport: the range is the child height
-- less the viewport, a wheel tick moves a useful distance (SCROLL_STEP), and the last row keeps
-- bottom padding so it is never cut mid-button.
local SCROLL_STEP, SCROLL_PADDING, SCROLL_SLACK = 48, 24, 160
local function scrollRange(contentHeight, viewportHeight)
  return math.max(0, (contentHeight or 0) + SCROLL_PADDING - (viewportHeight or 0))
end
local wheelState = setmetatable({}, { __mode = "k" })
-- Where each scroll frame is supposed to be. The game's template re-applies the scrollbar's own
-- value whenever the page's range changes, which undid wheel moves (a 4 px crawl and a page that
-- stopped a row short). The wheel, the scrollbar and any later range change all agree on this
-- one number.
local wantedScroll = setmetatable({}, { __mode = "k" })
local function enableWheel(scroll, getRange)
  scroll:EnableMouseWheel(true)
  local bar = scroll.ScrollBar
  if type(bar) ~= "table" or type(bar.SetValue) ~= "function" then bar = nil end
  if bar and bar.SetValueStep then bar:SetValueStep(1) end
  local function fullRange(self)
    local range = getRange()
    -- A page that knows its exact height and fits (the Crafting Request form) never scrolls, whatever the game measured.
    if range <= 1 and rawget(self, "exactFit") and self.exactFit() then return 0 end
    local real = self.GetVerticalScrollRange and self:GetVerticalScrollRange()
    -- Never stop short of the real end of the content: the larger of our estimate and the game's.
    if type(real) == "number" and real > range then range = real end
    return range
  end
  local function moveTo(self, target)
    wantedScroll[self] = target
    if bar and bar.SetMinMaxValues and bar.GetMinMaxValues then
      local _, barMax = bar:GetMinMaxValues()
      if type(barMax) ~= "number" or barMax < fullRange(self) then bar:SetMinMaxValues(0, fullRange(self)) end
    end
    self:SetVerticalScroll(target)
    if bar then bar:SetValue(target) end
  end
  scroll:SetScript("OnMouseWheel", function(self, delta)
    local range = fullRange(self)
    local from = wantedScroll[self] or self:GetVerticalScroll() or 0
    local target = math.max(0, math.min(range, from - delta * SCROLL_STEP))
    moveTo(self, target)
    -- /guilded debug scroll prints the last tick so a stuck page can be read from the game.
    local n = wheelState[self] and wheelState[self].n or 0
    wheelState[self] = { n = n + 1, delta = delta, from = from, target = target, range = range, after = self:GetVerticalScroll(), bar = bar and bar.GetValue and bar:GetValue() or nil }
  end)
  -- A range change (the page was resized or its text changed) must not move the page.
  if scroll.HookScript then
    pcall(scroll.HookScript, scroll, "OnScrollRangeChanged", function(self)
      local want = wantedScroll[self]
      if want and (self:GetVerticalScroll() or 0) ~= want then moveTo(self, math.min(want, fullRange(self))) end
    end)
  end
  -- Dragging the thumb is also a choice of position.
  if bar and bar.HookScript then
    pcall(bar.HookScript, bar, "OnValueChanged", function(_, value)
      if type(value) == "number" then wantedScroll[scroll] = value end
    end)
  end
end
function ns.resetScrollWanted(scroll) if scroll then wantedScroll[scroll] = 0 end end
ns.layoutMath = { scrollRange = scrollRange, SCROLL_STEP = SCROLL_STEP, SCROLL_PADDING = SCROLL_PADDING, PAGE_WIDTH = PAGE_WIDTH, settleRows = settleRows, at = at }

local function newLabel(parent, text, font)
  local l = parent:CreateFontString(nil, "OVERLAY", font or "GameFontNormal")
  l:SetJustifyH("LEFT")
  l:SetJustifyV("TOP")
  if l.SetSpacing then l:SetSpacing(2) end -- a wrapped text breathes: the font alone sets its lines almost touching
  l:SetText(text and text ~= "" and L(text) or "")
  return l
end

local function atan2(y, x)
  if math.atan2 then return math.atan2(y, x) end
  return math.atan(y, x)
end

-- Big actions (whole-group awards, ending a raid) need a second click
-- within 10 seconds instead of a popup dialog. Each arm owns its timeout.
local function confirmClick(b, label, action)
  local generation = 0
  b:SetScript("OnClick", function(self)
    generation = generation + 1
    if self.armed == true or not C_Timer then
      self.armed = false
      self:SetText(L(label))
      action()
      return
    end
    self.armed = true
    self:SetText(L("Confirm?"))
    local armedGeneration = generation
    C_Timer.After(10, function()
      if self.armed and generation == armedGeneration then
        self.armed = false
        self:SetText(L(label))
      end
    end)
  end)
end

-- ---------------------------------------------------------------------
-- Actions
-- ---------------------------------------------------------------------

local refresh

local function run(text)
  if not ns.runCommand then return end
  ns.runCommand(text)
  if refresh then refresh() end
end

local function selectedPlayer()
  local text = ui.playerBox and ui.playerBox:GetText() or ""
  return ns.normalizeName and ns.normalizeName(text)
end

local function needPlayer()
  local name = selectedPlayer()
  if not name then ns.message(L("Pick a player first: target them, or use Me / Group... next to Player.")) end
  return name
end

local function amount()
  local n = tonumber(ui.amountBox and ui.amountBox:GetText() or "")
  if not n or n <= 0 then ns.message(L("Enter an amount first.")) end
  return n and n > 0 and n or nil
end

local function reasonText()
  local text = ui.reasonBox and ui.reasonBox:GetText() or ""
  return (string.gsub(text, '"', ""))
end

local function setPlayer(name)
  if ui.playerBox and name and name ~= "" then
    ui.playerBox:SetText(ns.displayName(name))
    if refresh then refresh() end
  end
end

local function fillFromTarget()
  if UnitExists("target") and UnitIsPlayer("target") then
    setPlayer(ns.util.unitKey("target"))
  else
    ns.message(L("Target a player first."))
  end
end

-- ---------------------------------------------------------------------
-- Player picker: clickable list of raid/party members (or online guild)
-- ---------------------------------------------------------------------

local picker
local pickerButtons = {}

local function pickerNames()
  local names = ns.groupMembers and ns.groupMembers() or {}
  if #names <= 1 and GetNumGuildMembers and GetGuildRosterInfo then
    local seen = {}
    for _, name in ipairs(names) do seen[name] = true end
    for i = 1, GetNumGuildMembers() do
      local rosterName, _, _, _, _, _, _, _, online = GetGuildRosterInfo(i)
      local name = ns.normalizeName(rosterName)
      if online and name and not seen[name] then
        seen[name] = true
        table.insert(names, name)
      end
      if #names >= 40 then break end
    end
  end
  table.sort(names)
  return names
end

local function showPicker()
  if not picker then
    picker = CreateFrame("Frame", "GuildedPlayerPicker", panel, BackdropTemplateMixin and "BackdropTemplate" or nil)
    picker:SetFrameStrata("DIALOG")
    picker:SetFrameLevel(panel:GetFrameLevel() + 20)
    picker:SetPoint("TOPLEFT", panel, "TOPRIGHT", -4, 0)
    picker:EnableMouse(true)
    ns.skinned("frame", picker, "panel")
    if picker.SetBackdrop and not rawget(picker, "guildedFrameSkin") then
      picker:SetBackdrop({
        bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background",
        edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
        tile = true, tileSize = 32, edgeSize = 32,
        insets = { left = 11, right = 12, top = 12, bottom = 11 }
      })
    end
    picker.title = at(newLabel(picker, L("Pick a player")), picker, 18, -16)
    local close = ns.skinned("closeButton", CreateFrame("Button", nil, picker, "UIPanelCloseButton"))
    close:SetPoint("TOPRIGHT", picker, "TOPRIGHT", -4, -4)
    close:SetScript("OnClick", function() picker:Hide() end) -- not the template's HideUIPanel: see the window's close button
  end
  for _, b in ipairs(pickerButtons) do b:Hide() end
  local names = pickerNames()
  for i, name in ipairs(names) do
    local b = pickerButtons[i]
    if not b then
      b = newButton(picker, "", 104)
      pickerButtons[i] = b
    end
    at(b, picker, 16 + ((i - 1) % 2) * 108, -40 - math.floor((i - 1) / 2) * 24)
    b:SetText(ns.displayName(name))
    b:SetScript("OnClick", function() setPlayer(name); picker:Hide() end)
    b:Show()
  end
  picker.title:SetText(#names > 1 and L("Pick a player") or L("Nobody else found"))
  picker:SetWidth(248)
  picker:SetHeight(60 + math.ceil(math.max(#names, 1) / 2) * 24)
  picker:Show()
end

-- ---------------------------------------------------------------------
-- Tab pages
-- ---------------------------------------------------------------------

local function buildRaidPage(page)
  ui.raidInfo = at(newLabel(page, "", "GameFontHighlight"), page, 0, 0)

  at(newLabel(page, "Raid name"), page, 0, -32)
  ui.raidName = at(newEdit(page, 170), page, 86, -28)
  at(newButton(page, "Start raid", 90, function()
    local title = ui.raidName:GetText()
    run("start " .. (title ~= "" and title or "Raid"))
  end), page, 266, -28)
  local endButton = at(newButton(page, "End raid", 80), page, 360, -28)
  confirmClick(endButton, "End raid", function() run("end") end)

  at(newLabel(page, "Boss"), page, 0, -66)
  ui.bossName = at(newEdit(page, 170), page, 86, -62)
  at(newButton(page, "Target", 90, function()
    if not UnitExists("target") then ns.message(L("Target the boss first.")); return end
    -- Inside an instance the game can hide a creature's name; in the box it would make Record kill fail.
    local boss = UnitName("target")
    if type(boss) ~= "string" or ns.isSecret(boss) then ns.message(L("The game hides this name here. Type the boss's name.")); return end
    ui.bossName:SetText(boss)
  end), page, 266, -62)
  at(newButton(page, "Record kill", 80, function()
    local boss = ui.bossName:GetText()
    if boss == "" then ns.message(L("Type or target the boss first.")); return end
    run("boss " .. boss)
  end), page, 360, -62)

  at(newLabel(page, "Attendance for the selected player"), page, 0, -104)
  local x = 0
  ui.attendButtons = {}
  for _, status in ipairs({ "Present", "Late", "Absent" }) do
    local b = tip(at(newButton(page, status, 90, function()
      local name = needPlayer()
      if name then run("attendance " .. name .. " " .. string.upper(status)) end
    end), page, x, -124), "Needs a running raid: press Start raid first.")
    table.insert(ui.attendButtons, b)
    x = x + 96
  end
  -- "Seen" = everyone who was in the raid group at any point since Start
  -- raid (recorded automatically); players already marked keep their status.
  local seenButton = at(newButton(page, "Mark everyone seen present", 220), page, 0, -158)
  confirmClick(seenButton, "Mark everyone seen present", function() run("attendance seen") end)
  -- The selected raid core's roster: its players here PRESENT, its missing mains ABSENT.
  local rosterButton = tip(at(newButton(page, "From core roster", 160), page, 230, -158),
    "Marks the selected raid core's players here PRESENT and its missing mains ABSENT. Click twice.")
  confirmClick(rosterButton, "From core roster", function() run("attendance roster") end)

  -- A note on the running raid (it shows in the end-of-raid summary), templates, and the raid
  -- records kept on this PC (the same as /guilded raids and /guilded raids report).
  at(newLabel(page, "Note"), page, 0, -200)
  ui.raidNote = at(newEdit(page, 260), page, 86, -196)
  at(newButton(page, "Add note", 110, function()
    local text = ui.raidNote:GetText()
    if text == "" then ns.message(L("Type the note first.")); return end
    run("note " .. text)
    ui.raidNote:SetText("")
  end), page, 352, -196)
  tip(at(newButton(page, "Save as template", 140, function()
    local name = ui.raidName:GetText()
    if name == "" then ns.message(L("Type the template's name in Raid name first.")); return end
    run("template save " .. string.gsub(string.lower(name), "%s+", "-") .. " " .. name)
  end), page, 0, -234), "Saves the raid name with the selected raid core. Next time, type that name and Start raid.")
  at(newButton(page, "Templates", 90, function() run("template list") end), page, 146, -234)
  at(newButton(page, "Raid history", 140, function() run("raids 10") end), page, 242, -234)
  tip(at(newButton(page, "Attendance report", 140, function() run("raids report 10") end), page, 388, -234),
    "Each player's attendance, lates, loot and EP over the last 10 raids on this PC, to copy.")

  -- (24 Dec 2026) Under the raid's own controls: who of the next raid's signed-up raiders has no flask or food (Modules/RaidCheck.lua).
  if ns.raidCheck and ns.raidCheck.buildSection then
    ns.raidCheck.buildSection(page, { newLabel = newLabel, newButton = newButton, at = at, tip = tip, run = run, width = PAGE_WIDTH - 8,
      relayout = function()
        -- (31 Dec 2026) The fair bench hangs under this section: it moves along, and its own refresh lays the page out.
        if ns.fairBench and ns.fairBench.bottom() then ns.fairBench.refresh() elseif ui.relayoutCrafting then ui.relayoutCrafting() end
      end }, -270)
  end
  -- Under that: who of the next core raid's sign-ups sat out lately (Modules/FairBench.lua).
  if ns.fairBench then
    ns.fairBench.buildSection(page, { newLabel = newLabel, newButton = newButton, at = at, tip = tip, width = PAGE_WIDTH - 8,
      above = function() return ns.raidCheck and ns.raidCheck.bottom and ns.raidCheck.bottom() or 262 end,
      relayout = function() if ui.relayoutCrafting then ui.relayoutCrafting() end end })
  end
end

local function buildEpgpPage(page)
  ui.epgpInfo = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, 0)

  at(newLabel(page, "Amount"), page, 0, -62)
  ui.amountBox = at(newEdit(page, 60, true), page, 66, -58)
  local x = 136
  for _, preset in ipairs({ 5, 10, 25, 50, 100 }) do
    at(newButton(page, tostring(preset), 44, function() ui.amountBox:SetText(tostring(preset)) end), page, x, -58)
    x = x + 48
  end

  at(newLabel(page, "Reason"), page, 0, -94)
  ui.reasonBox = at(newEdit(page, 310), page, 66, -90)

  local function epgp(action)
    local name, n = needPlayer(), amount()
    if name and n then run(action .. " " .. name .. " " .. n .. " " .. reasonText()) end
  end
  at(newButton(page, "Award EP", 120, function() epgp("award") end), page, 0, -126)
  at(newButton(page, "Charge GP", 120, function() epgp("gp") end), page, 126, -126)
  at(newButton(page, "Deduct EP", 120, function() epgp("deduct") end), page, 252, -126)
  tip(at(newButton(page, "Deduct GP", 120, function() epgp("gpdeduct") end), page, 378, -126),
    "Takes GP back, for example a mistaken charge or a returned item. Never below 0.")
  local groupButton = at(newButton(page, "Award EP to whole group", 220), page, 0, -158)
  confirmClick(groupButton, "Award EP to whole group", function()
    local n = amount()
    if n then run("award group " .. n .. " " .. reasonText()) end
  end)

  local undoButton = tip(at(newButton(page, "Undo my last award", 170), page, 230, -158),
    "Takes back the last EP/GP entry you made (it stays in the ledger, marked voided). Click twice.")
  confirmClick(undoButton, "Undo my last award", function() run("undo") end)

  at(newLabel(page, "Loot and GP bidding are on the Loot page of the /guilded window.", "GameFontDisableSmall"), page, 0, -198)
  tip(at(newButton(page, "Open the Loot page", 170, function() ui.selectTabByName("Loot") end), page, 0, -218),
    "Opens the Guilded window on its Loot page. The guild window has no Loot tab.")
end

-- Epic items seen dropping (Loot.lua), on every page where an officer hands out loot: one press starts the item the way this core
-- decides loot. On a core with MS > OS +1 that press is the whole job: it asks the raid to roll.
local function buildDrops(page, top)
  local list = { rows = {} }
  at(newLabel(page, L("Dropped this raid"), "GameFontNormalSmall"), page, 0, top)
  for i = 1, 4 do
    local y = top - 16 - (i - 1) * 20
    local row = {}
    row.button = at(newButton(page, L("Drop"), 60, function()
      if row.index then run("drops " .. row.index) end
    end, 20), page, 0, y)
    row.label = at(newLabel(page, "", "GameFontHighlightSmall"), page, 66, y - 4)
    row.label:SetWidth(PAGE_WIDTH - 66)
    list.rows[i] = row
  end
  list.empty = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, top - 20)
  list.empty:SetWidth(PAGE_WIDTH)
  ui.dropLists = ui.dropLists or {}
  table.insert(ui.dropLists, list)
end

-- Opens the list of items still to hand over (Modules/Trades.lua); on every page where an officer awards loot. How many wait stands
-- on the button: the lines that said so under the Loot page lay on the window's own message line.
local function tradesButton(page, x, y)
  local b = tip(at(newButton(page, "To hand over", 120, function() if ns.trades then ns.trades.open() end end), page, x, y),
    "Items that went to somebody else than the player who carries them, with a Trade button each.")
  ui.tradeButtons = ui.tradeButtons or {}
  table.insert(ui.tradeButtons, { button = b, page = page })
  return b
end
local function countTrades()
  local open = ns.loot and ns.loot.openTrades and #ns.loot.openTrades() or 0
  if ui.tradeCount == open then return end
  ui.tradeCount = open
  for _, t in ipairs(ui.tradeButtons or {}) do
    t.button:SetText(L("To hand over") .. (open > 0 and " (" .. open .. ")" or ""))
    fitButton(t.button); settleRows(t.page)
  end
end

-- Loot: GP bidding on an item, or giving it directly at a set price.
local function buildLootPage(page)
  at(newLabel(page, "Item (click the box, then shift-click the item)"), page, 0, 0)
  ui.itemBox = placeholder(itemBox(at(newEdit(page, 400), page, 6, -18)), "Shift-click an item here, for example [Thunderfury]")

  at(newLabel(page, "Min GP"), page, 0, -52)
  ui.minGpBox = at(newEdit(page, 50, true), page, 60, -48)
  ui.minGpBox:SetText("10")
  local x = 120
  for _, preset in ipairs({ 10, 25, 50, 100 }) do
    at(newButton(page, tostring(preset), 44, function() ui.minGpBox:SetText(tostring(preset)) end), page, x, -48)
    x = x + 48
  end
  forModule("bidding", at(newLabel(page, "Time"), page, 0, -84))
  ui.bidSeconds = 30
  ui.secondsButtons = {}
  x = 60
  for _, seconds in ipairs({ 20, 30, 60 }) do
    local b = forModule("bidding", at(newButton(page, seconds .. "s", 50, function()
      ui.bidSeconds = seconds
      for s, button in pairs(ui.secondsButtons) do
        if s == seconds then button:LockHighlight() else button:UnlockHighlight() end
      end
    end), page, x, -80))
    ui.secondsButtons[seconds] = b
    x = x + 54
  end
  ui.secondsButtons[30]:LockHighlight()

  local function item()
    local text = ui.itemBox:GetText()
    if text == "" then ns.message(L("Put the item in the Item box first (shift-click it).")) end
    return text ~= "" and text or nil
  end
  local function minGp()
    local n = tonumber(ui.minGpBox:GetText())
    if not n then ns.message(L("Enter a minimum GP.")) end
    return n
  end

  forModule("bidding", at(newButton(page, "Open bidding", 110, function()
    local link, n = item(), minGp()
    if link and n then run("bid start " .. n .. " " .. link .. " " .. ui.bidSeconds) end
  end), page, 0, -114))
  forModule("bidding", at(newButton(page, "Close now", 90, function() run("bid close") end), page, 114, -114))
  forModule("bidding", at(newButton(page, "Award winner", 110, function()
    run("bid award")
    ui.itemBox:SetText("")
  end), page, 208, -114))
  local cancel = forModule("bidding", at(newButton(page, "Cancel", 80), page, 322, -114))
  confirmClick(cancel, "Cancel", function() run("bid cancel") end)

  -- The bids (or the council answers) as rows with an Award button each: Modules/LootAnswers.lua. Its place never changes size, so
  -- nothing below it moves under the mouse while bids come in.
  ui.lootRows = ns.lootAnswers.build(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH, run = run },
    { bids = true, awarded = function() ui.itemBox:SetText("") end })
  at(ui.lootRows.frame, page, 0, -144)

  at(newLabel(page, "Or skip bidding: give it straight to the selected Player for Min GP", "GameFontNormalSmall"), page, 0, -298)
  at(newButton(page, "Give directly", 110, function()
    local name, link, n = needPlayer(), item(), minGp()
    if name and link and n then
      local plain = string.match(link, "%[(.-)%]") or link
      run("loot " .. name .. " " .. plain .. " " .. (ns.pointsNeedCore and ns.pointsNeedCore() and 0 or n))
      if n > 0 then run("gp " .. name .. " " .. n .. " " .. plain) end
      ui.itemBox:SetText("")
    end
  end), page, 0, -314)
  forModule("bidding", at(newLabel(page, "Pugs without the addon bid by whispering you a number.", "GameFontDisableSmall"), page, 116, -319))

  buildDrops(page, -342)
  tradesButton(page, 220, -336)
end

-- Guild calendar, both ways with Discord (Modules/Calendar.lua). Creating an event is done from
-- a button here because some clients need a real click for it.
local function buildPublicRaidsPage(page)
  ui.pugRole = nil
  ui.pugPage = 1
  local function update()
    if not ns.publicRaids then return end
    local rows, fresh = ns.publicRaids.rows(ui.pugRole, ui.pugRealm:GetText())
    local count = math.max(1, math.ceil(#rows / 3))
    ui.pugPage = math.max(1, math.min(ui.pugPage, count))
    local text = ns.publicRaids.statusText(ui.pugRole, ui.pugRealm:GetText())
    for _, entry in ipairs(ui.pugRoles or {}) do
      if entry.role == ui.pugRole then entry.button:LockHighlight() else entry.button:UnlockHighlight() end
    end
    -- Summary and stale state are always visible. Rows have individual copy buttons.
    ui.pugStatus:SetText(fresh and (L("Snapshot from:") .. " " .. tostring(ns.util.whenText(GuildedPublicRaids.fetchedAt) or GuildedPublicRaids.fetchedAt) .. "\n" ..
      L("Counts may change. Join the host Discord and confirm there. Reload after companion sync.")) or text)
    for i, entry in ipairs(ui.pugRows) do
      local index = (ui.pugPage - 1) * 3 + i
      local row = rows[index]
      entry.index = index
      if row then
        local clean = function(value) return tostring(value or ""):gsub("|", ""):gsub("[%c]", " ") end
        entry.label:SetText("|cffffd100" .. clean(row.title) .. "|r - " .. clean(row.guildName) .. "\n"
          .. clean(ns.util.whenText(row.at) or (tostring(row.at or "") .. " UTC")) .. "\n"
          .. clean(row.realm) .. " / " .. clean(row.faction) .. " / " .. clean(row.language) .. "\n"
          .. string.format(L("Tank: %d | Healer: %d | DPS: %d"), row.tanks or 0, row.healers or 0, row.dps or 0))
        entry.button:Show()
      else
        entry.label:SetText(i == 1 and fresh and L("No open raids match these filters.") or "")
        entry.button:Hide()
      end
    end
    ui.pugPages:SetText(ui.pugPage .. " / " .. count)
    -- One page needs no Previous / Next.
    for _, widget in ipairs(ui.pugPaging or {}) do
      if count > 1 then widget:Show() else widget:Hide() end
    end
  end
  -- One line for where (realm, filter, the website), one for who (the roles), then the list.
  local realmLabel = at(newLabel(page, "Realm"), page, 0, -5)
  ui.pugRealm = at(newEdit(page, 210), page, 66, 0)
  if ui.pugRealm.ClearAllPoints then ui.pugRealm:ClearAllPoints(); ui.pugRealm:SetPoint("LEFT", realmLabel, "RIGHT", 16, 0) end
  -- Start on your own realm; clear the box to see every realm.
  local realmName = GetRealmName and GetRealmName()
  if type(realmName) == "string" and realmName ~= "" then ui.pugRealm:SetText(realmName) end
  tip(ui.pugRealm, "Your realm. Clear the box to see raids on every realm.")
  ui.pugRealm:SetScript("OnEnterPressed", function(self) self:ClearFocus(); ui.pugPage = 1; update() end)
  local filter = at(newButton(page, "Filter", 80, function() ui.pugPage = 1; update() end), page, 290, 0)
  if filter.ClearAllPoints then filter:ClearAllPoints(); filter:SetPoint("LEFT", ui.pugRealm, "RIGHT", 10, 0) end
  local roles = { { "All roles", nil }, { "Tank", "tanks" }, { "Healer", "healers" }, { "DPS", "dps" } }
  local previousRole
  ui.pugRoles = {}
  for i, choice in ipairs(roles) do
    local roleButton = at(newButton(page, choice[1], 90, function() ui.pugRole = choice[2]; ui.pugPage = 1; update() end), page, (i - 1) * 96, -34)
    ui.pugRoles[i] = { button = roleButton, role = choice[2] }
    -- Each beside the last, wherever its (translated, widened) width ends, so "Tous les roles" never overlaps "Tank".
    if previousRole then roleButton:ClearAllPoints(); roleButton:SetPoint("LEFT", previousRole, "RIGHT", 6, 0) end
    previousRole = roleButton
  end
  ui.pugStatus = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, -68)
  ui.pugStatus:SetWidth(PAGE_WIDTH)
  ui.pugRows = {}
  for i = 1, 3 do
    local entry = {}
    entry.label = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, -116 - (i - 1) * 84)
    entry.label:SetWidth(PAGE_WIDTH - 130)
    entry.button = at(newButton(page, "Copy Discord", 110, function()
      ns.publicRaids.copy(entry.index, ui.pugRole, ui.pugRealm:GetText())
    end), page, PAGE_WIDTH - 114, -116 - (i - 1) * 84)
    if entry.button.ClearAllPoints then entry.button:ClearAllPoints(); entry.button:SetPoint("TOPRIGHT", page, "TOPLEFT", PAGE_WIDTH, -116 - (i - 1) * 84) end
    ui.pugRows[i] = entry
  end
  local previous = at(newButton(page, "Previous", 90, function() ui.pugPage = ui.pugPage - 1; update() end), page, 0, -376)
  local nextPage = at(newButton(page, "Next", 90, function() ui.pugPage = ui.pugPage + 1; update() end), page, 96, -376)
  ui.pugPages = at(newLabel(page, ""), page, 200, -381)
  ui.pugPaging = { previous, nextPage, ui.pugPages }
  -- The website is the way to find raids when the snapshot is stale, so it sits beside the filters.
  local website = at(newButton(page, "Website", 100, function() ns.publicRaids.copy() end), page, PAGE_WIDTH - 100, 0)
  if website.ClearAllPoints then website:ClearAllPoints(); website:SetPoint("TOPRIGHT", page, "TOPLEFT", PAGE_WIDTH, 0) end
  tip(website,
    "Shows the website address to copy, where every open raid is listed.")
  local elapsed = 0
  page:SetScript("OnUpdate", function(_, dt)
    elapsed = elapsed + dt
    if elapsed >= 5 then elapsed = 0; update() end
  end)
  ui.refreshPugs = update
end

local function buildCalendarPage(page)
  -- Inside the game's calendar the page is narrower than PAGE_WIDTH; updateGuildScroll narrows
  -- these two labels to what is visible so they wrap instead of being cut off.
  ui.calendarIntro = at(newLabel(page, "Read the in-game guild calendar so the answers reach Discord, and make in-game events for your Discord raids.", "GameFontHighlightSmall"), page, 0, 0)
  ui.calendarIntro:SetWidth(PAGE_WIDTH)
  ui.calendarStatus = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, -70)
  ui.calendarStatus:SetWidth(PAGE_WIDTH)
  at(newButton(page, "Scan the calendar", 150, function()
    if ns.calendar then ns.message(L("Reading the guild calendar...")); ns.calendar.sync(false) end
  end), page, 0, -32)
  at(newButton(page, "Sync next missing event", 200, function()
    if ns.calendar then ns.calendar.createMissing() end
  end), page, 156, -32)
end

-- Soft reserves: everyone reserves for the raid; officers open, lock and roll.
local function buildReservePage(page)
  at(newLabel(page, "Item (click the box, then shift-click the item)"), page, 0, 0)
  ui.reserveItemBox = itemBox(at(newEdit(page, 400), page, 6, -18))
  local function itemText()
    local text = ui.reserveItemBox:GetText()
    if text == "" then ns.message(L("Put the item in the Item box first (shift-click it).")) end
    return text ~= "" and text or nil
  end
  at(newButton(page, "Reserve", 90, function()
    local text = itemText()
    if text then run("reserve add " .. text) end
  end), page, 0, -46)
  at(newButton(page, "Remove", 90, function()
    local text = itemText()
    if text then run("reserve remove " .. text) end
  end), page, 94, -46)
  local who = at(newButton(page, "Who reserved it", 120, function()
    local text = itemText()
    if text then run("reserve who " .. text) end
  end), page, 188, -46)

  -- An item nobody reserved: everybody types /roll. Beside the last button, wherever its translated width ends.
  local rolls = forModule("reserve", at(newButton(page, "Rolls in chat", 120, function()
    local text = itemText()
    if text then run("rolls " .. text) end
  end), page, 314, -46), true)
  if rolls.ClearAllPoints then rolls:ClearAllPoints(); rolls:SetPoint("LEFT", who, "RIGHT", 6, 0) end
  tip(rolls, "Everybody types /roll for main spec or /roll 99 for off-spec. Guilded lists the rolls, the fewest +1 first.")

  forModule("reserve", at(newLabel(page, "Per player", "GameFontNormalSmall"), page, 0, -84), true)
  ui.reserveLimitBox = forModule("reserve", at(newEdit(page, 30, true), page, 66, -80), true)
  ui.reserveLimitBox:SetText("1")
  forModule("reserve", at(newButton(page, "Open list", 90, function()
    run("reserve open " .. (tonumber(ui.reserveLimitBox:GetText()) or 1))
  end), page, 106, -80), true)
  forModule("reserve", at(newButton(page, "Lock", 70, function() run("reserve lock") end), page, 202, -80), true)
  forModule("reserve", at(newButton(page, "Unlock", 70, function() run("reserve unlock") end), page, 278, -80), true)
  local clear = forModule("reserve", at(newButton(page, "Clear all", 80), page, 354, -80), true)
  confirmClick(clear, "Clear all", function() run("reserve clear") end)
  forModule("reserve", at(newButton(page, "Roll between reservers", 170, function()
    local text = itemText()
    if text then run("reserve roll " .. text) end
  end), page, 0, -110), true)
  local award = forModule("reserve", at(newButton(page, "Award to selected Player", 170, function()
    local text, name = itemText(), needPlayer()
    if text and name then run("reserve award " .. name .. " " .. text) ui.reserveItemBox:SetText("") end
  end), page, 176, -110), true)
  local trades = forModule("reserve", tradesButton(page, 352, -110), true)
  if trades.ClearAllPoints then trades:ClearAllPoints(); trades:SetPoint("LEFT", award, "RIGHT", 6, 0) end

  -- The rolls of an open item take the place of the reserve list until it is awarded.
  ui.reserveRows = ns.lootAnswers.build(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH, run = run },
    { awarded = function() ui.reserveItemBox:SetText("") end })
  at(ui.reserveRows.frame, page, 0, -146)
  ui.reserveStatus = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, -146)
  ui.reserveStatus:SetWidth(PAGE_WIDTH)
end

-- Loot council: officers open an item, raiders answer BiS / Upgrade / Off-spec / Pass, officers award.
local function buildCouncilPage(page)
  at(newLabel(page, "Item (click the box, then shift-click the item)"), page, 0, 0)
  ui.councilItemBox = itemBox(at(newEdit(page, 400), page, 6, -18))
  at(newLabel(page, "Time"), page, 0, -52)
  ui.councilSeconds = 60
  ui.councilSecondsButtons = {}
  local function pickSeconds(seconds)
    ui.councilSeconds = seconds
    for s, button in pairs(ui.councilSecondsButtons) do
      if s == seconds then button:LockHighlight() else button:UnlockHighlight() end
    end
  end
  local x = 60
  for _, seconds in ipairs({ 30, 60, 120 }) do
    local b = at(newButton(page, seconds .. "s", 50, function() pickSeconds(seconds) end), page, x, -48)
    ui.councilSecondsButtons[seconds] = b
    x = x + 54
  end
  ui.councilSecondsButtons[60]:LockHighlight()
  -- Any item, any raider, addon or not: they /roll in chat and the rolls land in the rows below.
  local rolls = at(newButton(page, "Rolls in chat", 120, function()
    local text = ui.councilItemBox:GetText()
    if text == "" then ns.message(L("Put the item in the Item box first (shift-click it).")) return end
    run("rolls " .. text .. " " .. ui.councilSeconds)
  end), page, x + 12, -48)
  tip(rolls, "Everybody types /roll for main spec or /roll 99 for off-spec. Guilded lists the rolls, the fewest +1 first.")

  local function kind() return ns.council and ns.council.kindNow and ns.council.kindNow() or "council" end
  local open = at(newButton(page, "Open council", 110, function()
    local text = ui.councilItemBox:GetText()
    if text == "" then ns.message(L("Put the item in the Item box first (shift-click it).")) return end
    -- "drop" opens the item the way the picked core hands out loot; this button always opened a loot council.
    run((kind() == "council" and "council start " or "drop ") .. text .. " " .. ui.councilSeconds)
  end), page, 0, -80)
  at(newButton(page, "Close now", 90, function() run("council close") end), page, 114, -80)
  local cancel = at(newButton(page, "Cancel", 80), page, 210, -80)
  confirmClick(cancel, "Cancel", function() run("council cancel") end)

  local awardFor = at(newLabel(page, "Award for", "GameFontNormalSmall"), page, 0, -114)
  awardFor:SetWidth(PAGE_WIDTH - 8)
  local gpLabel = at(newLabel(page, "GP", "GameFontNormalSmall"), page, 200, -114)
  ui.councilGpBox = at(newEdit(page, 50, true), page, 226, -110)
  ui.councilGpBox:SetText("0")
  at(newButton(page, "Award selected Player", 160, function()
    local name = needPlayer()
    if name then run("council award " .. name .. (kind() == "council" and " " .. (tonumber(ui.councilGpBox:GetText()) or 0) or "")) ui.councilItemBox:SetText("") end
  end), page, 0, -134)
  local top = at(newButton(page, "Award top pick", 120, function()
    run("council award")
    ui.councilItemBox:SetText("")
  end), page, 166, -134)
  tradesButton(page, 292, -134)
  -- Another officer's council shows in the rows below with a Vote button each (the host counts the votes).
  ui.councilRows = ns.lootAnswers.build(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH, run = run },
    { gp = function() return ui.councilGpBox:GetText() end, awarded = function() ui.councilItemBox:SetText("") end })
  at(ui.councilRows.frame, page, 0, -168)
  local whisper = at(newLabel(page, "Members without the addon whisper you: bis, upgrade, os or pass.", "GameFontDisableSmall"), page, 0, -314)
  whisper:SetWidth(PAGE_WIDTH - 8); whisper:SetJustifyH("LEFT")
  buildDrops(page, -344)
  -- (31 Dec 2026, game check of 10.4.0) A core on MS > OS +1 or on set prices uses this page too, and read "loot council" and a GP box
  -- on it. The words, the box and what the first button opens follow the core's own way.
  -- The officer's own roll, in the row of the button that is hidden then: a popup would lie on this page.
  local rollMain = at(newButton(page, "Roll main spec", 110, function() run("council want") end), page, 234, -48)
  local rollOff = at(newButton(page, "Roll off-spec", 100, function() run("council os") end), page, 350, -48)
  if rollOff.ClearAllPoints then rollOff:ClearAllPoints(); rollOff:SetPoint("LEFT", rollMain, "RIGHT", 6, 0) end
  local shown
  ui.councilWords = function()
    local can = ns.council and ns.council.canRoll and ns.council.canRoll()
    if can then rollMain:Show(); rollOff:Show() else rollMain:Hide(); rollOff:Hide() end
    local now = kind()
    if now == shown then return end
    shown = now
    local council = now == "council"
    local rolling = now == "msos" or now == "roll"
    open:SetText(L(council and "Open council" or rolling and "Ask for rolls" or "Open item"))
    -- On a core that always rolls, the first button does just that.
    if rolling then rolls:Hide() else rolls:Show() end
    if not ns.council or not ns.council.current then pickSeconds(rolling and 30 or 60) end -- a roll is quicker than an answer
    top:SetText(L(council and "Award top pick" or "Award first in line"))
    awardFor:SetText(L(council and "Award for" or rolling and "Main spec first, then the fewest +1 in this raid, then a roll. A main spec win counts +1."
      or "Every item has its set price. The highest PR that wants it gets it and pays that price."))
    whisper:SetText(L(council and "Members without the addon whisper you: bis, upgrade, os or pass."
      or rolling and "One announcement, one roll each: /roll 100 for main spec, /roll 99 for off-spec. Any main spec roll beats every off-spec roll." or "Members without the addon whisper you: want, os or pass."))
    if council then gpLabel:Show(); ui.councilGpBox:Show() else gpLabel:Hide(); ui.councilGpBox:Hide() end
    fitButton(open); fitButton(top); settleRows(page)
  end
  ui.councilWords()
end

-- Local guild: set up a guild's raid teams and loot without Discord, in three numbered steps, each
-- with one line saying what it is for. Every button says what happened in chat.
local LOOT_MODES = { "EPGP", "COUNCIL", "RESERVE", "PRIORITY", "MS_OS_PLUS1" }
local LOOT_MODE_HELP = {
  EPGP = "GP bids: players earn EP for raiding and bid GP on each item; the highest bid wins and pays it.",
  COUNCIL = "Loot council: raiders answer BiS, upgrade or off-spec, and officers decide who gets the item.",
  RESERVE = "Soft reserves: players reserve items before the raid; when one drops, its reservers roll (SR = how many each).",
  PRIORITY = "EPGP priority: every item has a set GP price; it goes to the highest PR (EP/GP) of those who want it.",
  MS_OS_PLUS1 = "MS > OS rolls, +1: main spec before off-spec; whoever won less in this raid goes first, and a tie is rolled.",
}
local function buildLocalGuildPage(page)
  local y = 0
  local function heading(text) at(newLabel(page, text, "GameFontNormal"), page, 0, y); y = y - 18 end
  local function hint(text)
    local label = at(newLabel(page, text, "GameFontDisableSmall"), page, 0, y)
    label:SetWidth(PAGE_WIDTH - 8)
    -- A translated hint can take a third line: the row under it moves down.
    local height = label.GetStringHeight and label:GetStringHeight()
    y = y - math.max(28, type(height) == "number" and math.ceil(height) + 6 or 0)
  end
  local function selectedCore()
    local core = ns.loot and ns.loot.core()
    return core and core.localOnly and core or nil
  end
  local function needCore()
    local core = selectedCore()
    if not core then ns.message(L("Create a raid core first (step 1).")) end
    return core
  end

  at(newLabel(page, "Run your guild's raid teams, loot and EP/GP right here: no Discord needed. Follow the steps in order.", "GameFontHighlightSmall"), page, 0, y):SetWidth(PAGE_WIDTH - 8)
  y = y - 30

  heading("1. Create a raid core")
  hint("A core is one raid team, for example \"Tuesday MC\". Type its name and press Create. Next core switches between teams.")
  local coreBox = placeholder(at(newEdit(page, 220), page, 6, y), "Core name")
  tip(at(newButton(page, "Create core", 130, function()
    if not ns.localGuild then return end
    local name = (coreBox:GetText() or ""):match("^%s*(.-)%s*$")
    if name == "" then ns.message(L("Type a name for the raid core first.")); return end
    if ns.localGuild.create(name) then
      coreBox:SetText("")
      ns.message(string.format(L("Raid core %s created and selected. Next: choose its loot system (step 2)."), name))
    end
    refresh()
  end), page, 240, y), "Creates the raid team and selects it.")
  tip(at(newButton(page, "Next core", 130, function()
    local cores = ns.localGuild and ns.localGuild.rules().cores or {}
    if #cores == 0 then ns.message(L("No raid core yet: create one first.")); return end
    local current = ns.loot and ns.loot.core()
    local index = 0; for i, core in ipairs(cores) do if current and core.id == current.id then index = i end end
    local nextCore = cores[index + 1] or cores[1]
    run("core " .. nextCore.id)
    refresh()
  end), page, 380, y), "Selects the next raid core. Steps 2 and 3 apply to the selected core.")
  y = y - 40

  heading("2. Choose how loot is given")
  hint("Click the first button to change the system, set how many soft reserves each player gets, then Save.")
  local mode, limit = 1, 1
  local modeButton, limitButton
  local function showMode()
    modeButton:SetText(ns.loot and ns.loot.label and ns.loot.label(LOOT_MODES[mode]) or LOOT_MODES[mode])
    limitButton:SetText(string.format(L("SR: %d each"), limit))
  end
  modeButton = at(newButton(page, "EPGP", 170, function() mode = mode % #LOOT_MODES + 1; showMode() end), page, 0, y)
  modeButton:HookScript("OnEnter", function(self)
    if not GameTooltip then return end
    GameTooltip:SetOwner(self, "ANCHOR_TOP")
    GameTooltip:AddLine(L(LOOT_MODE_HELP[LOOT_MODES[mode]]), 1, 1, 1, true)
    GameTooltip:AddLine(L("Click to change."), 0.6, 0.6, 0.6, true)
    GameTooltip:Show()
  end)
  modeButton:HookScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  limitButton = tip(at(newButton(page, "SR: 1 each", 120, function() limit = limit % 10 + 1; showMode() end), page, 180, y),
    "Soft reserves per player (used by the soft-reserve system). Click to change.")
  tip(at(newButton(page, "Save loot rules", 150, function()
    local core = needCore()
    if not (core and ns.localGuild) then return end
    if ns.localGuild.configure(core.id, LOOT_MODES[mode], limit) then
      ns.message(string.format(L("%s now uses %s. Next: add your raiders (step 3)."), core.name,
        ns.loot and ns.loot.label and ns.loot.label(LOOT_MODES[mode]) or LOOT_MODES[mode]))
    end
    refresh()
  end), page, 310, y), "Saves the loot system for the selected core.")
  -- Show the selected core's own rules, not a default the player might save over them by mistake.
  ui.localGuildSync = function()
    local core = selectedCore()
    if not core then return end
    for i, value in ipairs(LOOT_MODES) do if value == core.mode then mode = i end end
    limit = tonumber(core.reserves) or 1
    showMode()
  end
  showMode()
  y = y - 40

  heading("3. Add your raiders")
  hint("Type a character's name, pick their role and Main (plays every week) or Bench, then Add. Use Add again to change someone.")
  local player = placeholder(at(newEdit(page, 200), page, 6, y), "Character name")
  local roles, role, spot = { "DPS", "TANK", "HEALER" }, 1, "main"
  local roleNames = { DPS = "DPS", TANK = "Tank", HEALER = "Healer" }
  local roleButton, spotButton
  roleButton = tip(at(newButton(page, "DPS", 90, function() role = role % #roles + 1; roleButton:SetText(L(roleNames[roles[role]])) end), page, 220, y), "Role. Click to change.")
  spotButton = tip(at(newButton(page, "Main", 90, function() spot = spot == "main" and "bench" or "main"; spotButton:SetText(L(spot == "main" and "Main" or "Bench")) end), page, 320, y),
    "Main raiders play every week; Bench is the backup list. Click to change.")
  y = y - 32
  local function typedName()
    local name = (player:GetText() or ""):match("^%s*(.-)%s*$")
    if name == "" then ns.message(L("Type the character's name first.")); return nil end
    return name
  end
  tip(at(newButton(page, "Add / update", 130, function()
    local core, name = needCore(), typedName()
    if not (core and name and ns.localGuild) then return end
    if ns.localGuild.member(core.id, name, roles[role], spot) then
      player:SetText("")
      ns.message(string.format(L("%s added to %s (%s, %s)."), name, core.name, L(roleNames[roles[role]]), L(spot == "main" and "Main" or "Bench")))
    else ns.message(L("That name could not be added: check the spelling (no links), or the 80-player limit.")) end
    refresh()
  end), page, 0, y), "Adds the character to the selected core, or updates their role and spot.")
  local remove = at(newButton(page, "Remove player", 130), page, 140, y)
  tip(remove, "Takes the typed character off the selected core. Click twice to confirm.")
  confirmClick(remove, "Remove player", function()
    local core, name = needCore(), typedName()
    if not (core and name and ns.localGuild) then return end
    if ns.localGuild.remove(core.id, name, true) then
      player:SetText("")
      ns.message(string.format(L("%s removed from %s."), name, core.name))
    else ns.message(string.format(L("%s is not on %s."), name, core.name)) end
    refresh()
  end)
  y = y - 40

  heading("Share and keep safe")
  hint("Publish shows the EP/GP standings to every member. Backup saves a copy another officer can load with Restore. Officers can also share awards as they happen: /guilded ledgersync on.")
  tip(at(newButton(page, "Publish standings", 150, function() run("standings publish") end), page, 0, y), "Sends the current EP/GP standings to guild members.")
  tip(at(newButton(page, "Backup", 130, function() run("backup") end), page, 160, y), "Shows a code with this guild's data: copy it (Ctrl+C) somewhere safe, or give it to another officer.")
  tip(at(newButton(page, "Restore preview", 130, function() run("restore") end), page, 300, y), "Shows what a backup would change before you load it.")
  y = y - 40

  ui.localGuildInfo = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, y)
  ui.localGuildInfo:SetWidth(PAGE_WIDTH - 8)
  ui.localGuildInfoTop = -y
end

local function buildMePage(page)
  at(newButton(page, L("Check my gear"), 180, function() run("inspect") end), page, 0, 0)
  tip(at(newButton(page, L("My EP/GP history"), 170, function() run("history") end), page, 190, 0),
    "Your last EP/GP entries and loot, asked from an online officer (officers: from this PC).")
  ui.gearInfo = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, -30)
  ui.gearInfo:SetWidth(PAGE_WIDTH)

  local attuneBlock = CreateFrame("Frame", nil, page)
  attuneBlock:SetWidth(PAGE_WIDTH)
  attuneBlock:SetHeight(120)
  attuneBlock:SetPoint("TOPLEFT", ui.gearInfo, "BOTTOMLEFT", 0, -14)
  at(newLabel(attuneBlock, L("Attunements")), attuneBlock, 0, 0)
  local x = 0
  for _, preset in ipairs(ATTUNEMENT_PRESETS) do
    at(newButton(attuneBlock, preset, 104, function() ui.attuneBox:SetText(preset) end), attuneBlock, x, -20)
    x = x + 108
  end
  ui.attuneBox = placeholder(at(newEdit(attuneBlock, 200), attuneBlock, 6, -52), "Or type another one")
  local function attune(clear)
    local key = string.gsub(ui.attuneBox:GetText(), '"', "")
    if key == "" then ns.message(L("Pick or type an attunement first.")); return end
    local target = selectedPlayer()
    if ns.isOfficer() and target and target ~= ns.playerName() then
      run('attune ' .. target .. ' "' .. key .. '"' .. (clear and " clear" or ""))
    else
      run('attune "' .. key .. '"' .. (clear and " clear" or ""))
    end
  end
  at(newButton(attuneBlock, L("Mark done"), 90, function() attune(false) end), attuneBlock, 214, -52)
  at(newButton(attuneBlock, L("Clear"), 70, function() attune(true) end), attuneBlock, 308, -52)
  ui.attuneInfo = at(newLabel(attuneBlock, "", "GameFontHighlightSmall"), attuneBlock, 0, -84)
  ui.attuneInfo:SetWidth(PAGE_WIDTH)
end

local function standingsCores()
  local rules = ns.getLootRules and ns.getLootRules()
  return rules and rules.cores or {}
end

local function standingsCore()
  if ui.standingsCoreId == nil then
    local active = ns.loot and ns.loot.core and ns.loot.core()
    ui.standingsCoreId = active and active.id or ""
    if not active then
      local found
      for _, core in ipairs(standingsCores()) do
        for _, member in ipairs(core.roster or {}) do
          if member.name == ns.playerName() then
            if found and found ~= core.id then return nil end
            found = core.id
          end
        end
      end
      ui.standingsCoreId = found or ""
    end
  end
  for _, core in ipairs(standingsCores()) do
    if core.id == ui.standingsCoreId then return core end
  end
  ui.standingsCoreId = ""
end

local function buildStandingsPage(page)
  ui.standingsView = at(newButton(page, "Guild-wide standings", 260, function()
    local cores, index = standingsCores(), 0
    for i, core in ipairs(cores) do if core.id == ui.standingsCoreId then index = i end end
    ui.standingsCoreId = cores[index + 1] and cores[index + 1].id or ""
    refresh()
  end), page, 0, 0)
  tip(ui.standingsView, "Click to switch between guild-wide standings and each core's roster. This does not change the loot core.")
  ui.standingsScope = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, -28)
  ui.standingsPlayer = at(newLabel(page, "", "GameFontHighlight"), page, 0, -52)
  ui.standingsPlayer:SetWidth(PAGE_WIDTH)
  ui.standingsList = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, -80)
  ui.standingsList:SetWidth(PAGE_WIDTH)
  local sheet = at(newButton(page, "Copy for Excel", 140, function() run("sheet standings") end), page, 0, -420)
  sheet:ClearAllPoints()
  local board = ns.standingsTable.build(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH,
    resized = function() if ui.standingsResized then ui.standingsResized() end end })
  board:ClearAllPoints()
  board:SetPoint("TOPLEFT", ui.standingsList, "BOTTOMLEFT", 0, -8)
  sheet:SetPoint("TOPLEFT", board, "BOTTOMLEFT", 0, -12)
  tip(sheet, "Shows the standings as a table to copy (Ctrl+C) and paste into Excel or Google Sheets. /guilded sheet loot||attendance||raids||dungeons for the others.")
  -- Standalone guilds (no Discord bot): the officer's own ledger becomes everyone's standings.
  local publish = officerOnly(at(newButton(page, "Share my ledger as standings", 230), page, 0, -420))
  ui.standingsPublish = publish
  publish:ClearAllPoints()
  publish:SetPoint("TOPLEFT", sheet, "TOPRIGHT", 6, 0)
  confirmClick(publish, "Share my ledger as standings", function() run("standings publish") end)
  tip(publish, "For guilds without the Discord bot: sends the EP and GP recorded on this PC to the guild as the standings. A newer upload from the bot replaces them.")
end

-- A box showing a link that can be selected and copied (Ctrl+C); typing does not change it.
local function copyBox(parent, text, width)
  local box = newEdit(parent, width)
  box:SetText(text)
  if box.SetCursorPosition then box:SetCursorPosition(0) end
  box:SetScript("OnTextChanged", function(self, user)
    if user and self:GetText() ~= text then self:SetText(text) end
  end)
  box:SetScript("OnEditFocusGained", function(self) if self.HighlightText then self:HighlightText() end end)
  return box
end

-- (9.5.4) A command that prints several lines (Diagnostics, All commands) shows them in a copy box of its own instead of
-- leaving only the last line in the one-line status at the bottom of the window.
local function runInBox(command, title)
  ui.capture = {}
  run(command)
  local lines = ui.capture
  ui.capture = nil
  if #lines > 1 and ns.showCopyText then
    local text = table.concat(lines, "\n"):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")
    ns.showCopyText(text, title)
  end
end

-- (5 Dec 2026) Settings in the Guilded window is a short quick-settings page: real check boxes for the switches people
-- change most (the same entries as the game's Options > AddOns > Guilded page, Modules/SettingsPage.lua), one clear
-- button to that page for everything else, and the help tools. The on/off button pairs and the announcements block that
-- repeated the Options page are gone; Diagnostics, Backup, Guilded setup and Advanced stay here.
local QUICK_COLUMNS = 2
local function buildGeneralSettings(page)
  tip(at(newButton(page, "All settings: Options > AddOns > Guilded", 300, function() if ns.options and ns.options.open then ns.options.open() end end, 24), page, 0, 0),
    "Opens Guilded's page in the game's options: every setting in tabs, each with a description.")
  -- Advanced: info and data, developer tools, speed report and the GRM import.
  tip(at(newButton(page, "Advanced...", 136, function() if ui.showAdvanced then ui.showAdvanced(true) end end), page, PAGE_WIDTH - 136, 0), "Data and guildmate status, test tools, speed report, GRM import. Closed by default.")

  local tools = {
    { "Diagnostics", function() runInBox("diag", L("Diagnostics")) end },
    { "All commands", function() runInBox("help", L("All commands")) end },
    { "Guilded setup", function() run("setup") end },
    { "Raid status", function() run("status") end },
    { "Addon version", function() run("version") end },
  }
  for i, item in ipairs(tools) do
    at(newButton(page, L(item[1]), 136, item[2]), page, ((i - 1) % 4) * 142, -32 - math.floor((i - 1) / 4) * 28)
  end
  officerOnly(at(newButton(page, "Backup", 136, function() run("backup") end), page, 142, -60))
  officerOnly(tip(at(newButton(page, "Officer setup", 136, function() run("officer list") end), page, 284, -60), "Who counts as an officer in this guild."))

  at(newLabel(page, "Quick settings", "GameFontNormal"), page, 0, -98)
  ui.quickChecks = {}
  local quick = ns.settingsPage and ns.settingsPage.quickEntries and ns.settingsPage.quickEntries() or {}
  local columnWidth = math.floor(PAGE_WIDTH / QUICK_COLUMNS)
  for i, entry in ipairs(quick) do
    local box = at(newCheck(page, entry.short), page, ((i - 1) % QUICK_COLUMNS) * columnWidth, -118 - math.floor((i - 1) / QUICK_COLUMNS) * 24)
    tip(box, entry.desc)
    box:SetScript("OnClick", function(self)
      pcall(entry.set, self:GetChecked() and true or false)
      if ui.refreshQuick then ui.refreshQuick() end
    end)
    ui.quickChecks[#ui.quickChecks + 1] = { box = box, entry = entry }
  end
  local quickBottom = -118 - math.ceil(#quick / QUICK_COLUMNS) * 24
  ui.refreshQuick = function()
    for _, row in ipairs(ui.quickChecks or {}) do
      local ok, value = pcall(row.entry.get)
      row.box:SetChecked(ok and value and true or false)
    end
  end
  page:HookScript("OnShow", function() ui.refreshQuick() end)

  -- Window size, kept between sessions.
  -- One row: label, then the buttons each beside the last (a translated label or button may be wider than in English).
  local sizeLabel = at(newLabel(page, "Window size", "GameFontNormalSmall"), page, 0, quickBottom - 14)
  local smaller = tip(at(newButton(page, "-", 30, function() run("menu scale smaller") end), page, 90, quickBottom - 10), "Smaller window")
  smaller:ClearAllPoints(); smaller:SetPoint("LEFT", sizeLabel, "RIGHT", 10, 0)
  local bigger = tip(at(newButton(page, "+", 30, function() run("menu scale bigger") end), page, 124, quickBottom - 10), "Bigger window")
  bigger:ClearAllPoints(); bigger:SetPoint("LEFT", smaller, "RIGHT", 4, 0)
  local resetSize = tip(at(newButton(page, "Reset", 60, function() run("menu scale reset") end), page, 158, quickBottom - 10), "Normal size, back in the middle of the screen")
  resetSize:ClearAllPoints(); resetSize:SetPoint("LEFT", bigger, "RIGHT", 4, 0)

  -- (9.5.4) The companion download links are on Home until the character is linked; they are not repeated here.

  -- No tip line here: Blizzard's add-on policy keeps those off the game (tests/addon-no-tip-request.test.ts).
  local help = at(newLabel(page,
    L("Minimap button hidden? /guilded minimap show. Problem? Press Diagnostics and send a screenshot to an officer. A key can open this window: Options > Keybindings > Guilded."),
    "GameFontHighlightSmall"), page, 0, quickBottom - 44)
  help:SetWidth(PAGE_WIDTH - 40)

  -- Optional modules: your own switch, and (officers) the guild-wide one. There are more of
  -- these than fit in the page, so they scroll instead of running off the bottom of the window.
  -- The heading hangs below the help text (however many lines it wraps to), never over it.
  local modulesHeading = newLabel(page, L("Modules"), "GameFontNormal")
  modulesHeading:SetPoint("TOPLEFT", help, "BOTTOMLEFT", 0, -18)
  local scroll = ns.skinned("scrollBar", CreateFrame("ScrollFrame", nil, page, "UIPanelScrollFrameTemplate"))
  scroll:SetPoint("TOPLEFT", modulesHeading, "BOTTOMLEFT", 0, -6)
  -- Keep the last module row clear of the shared status footer.
  scroll:SetPoint("BOTTOMRIGHT", page, "BOTTOMRIGHT", -24, 24)
  local scrollChild = CreateFrame("Frame", nil, scroll)
  scrollChild:SetWidth(PAGE_WIDTH - 24)
  local moduleHeight = math.max(1, #(ns.MODULES or {}) * 22)
  -- Bottom padding so the last row is reachable whole, not cut at the viewport edge.
  scrollChild:SetHeight(moduleHeight + SCROLL_PADDING * 2 + SCROLL_SLACK)
  scroll:SetScrollChild(scrollChild)
  ui.moduleScroll = scroll
  enableWheel(scroll, function() return scrollRange(moduleHeight + SCROLL_PADDING, scroll:GetHeight()) end)

  ui.moduleRows = {}
  for i, module in ipairs(ns.MODULES or {}) do
    local y = -(i - 1) * 22
    local row = { key = module.key, parent = scrollChild, y = y }
    row.label = at(newLabel(scrollChild, "", "GameFontHighlightSmall"), scrollChild, 0, y - 6)
    row.label:SetWidth(330)
    row.mine = at(newButton(scrollChild, "", 86, function()
      local s = ns.getSettings and ns.getSettings()
      local mineOff = s and s.modules and s.modules[module.key] == false
      run("modules " .. (mineOff and "on " or "off ") .. module.key)
    end), scrollChild, 334, y)
    row.guild = officerOnly(at(newButton(scrollChild, "", 110, function()
      local s = ns.getSettings and ns.getSettings()
      local guildOff = s and s.guildModules and s.guildModules.off and s.guildModules.off[module.key]
      run("modules guild " .. (guildOff and "on " or "off ") .. module.key)
    end), scrollChild, 424, y))
    ui.moduleRows[i] = row
  end
end

-- Crafting (9.2): one page. Search an item (a name, or shift-click it), see who can craft it, press Request;
-- your requests and the ones for you below; Share my recipes; Advanced holds your professions, cooldowns and
-- order alerts. The page itself lives in Modules/CraftOrders.lua (it owns the requests and the order actions).
local function buildCraftingPage(page)
  if not (ns.craftOrders and ns.craftOrders.buildCraftingPage) then return end
  ns.craftOrders.buildCraftingPage(page, { newLabel = newLabel, newButton = newButton, newEdit = newEdit, at = at, width = PAGE_WIDTH,
    placeholder = placeholder, itemBox = itemBox, run = run, ui = ui, skinNav = skinNav,
    relayout = function() if ui.relayoutCrafting then ui.relayoutCrafting() end end })
end

-- The Ready page: everyone in your raid or party, worst first, one icon per check and why.
-- Green tick = there, red cross = missing (and required), grey = missing but not required,
-- question mark = the game hides it and nobody could tell, amber = running out.
local READY_ROWS = 15
local READY_COLORS = { READY = "|cff55dd55", PARTIAL = "|cffffcc33", NOT_READY = "|cffff5555", NODATA = "|cff999999" }
local CELL_TEXTURE = {
  ok = "Interface\\RaidFrame\\ReadyCheck-Ready", warn = "Interface\\RaidFrame\\ReadyCheck-Ready",
  bad = "Interface\\RaidFrame\\ReadyCheck-NotReady", none = "Interface\\RaidFrame\\ReadyCheck-NotReady",
  unknown = "Interface\\RaidFrame\\ReadyCheck-Waiting", waiting = "Interface\\RaidFrame\\ReadyCheck-Waiting",
  ready = "Interface\\RaidFrame\\ReadyCheck-Ready", notready = "Interface\\RaidFrame\\ReadyCheck-NotReady",
  silent = "Interface\\RaidFrame\\ReadyCheck-NotReady"
}
-- Tint per state: { red, green, blue, alpha }.
local CELL_TINT = {
  ok = { 1, 1, 1, 1 }, warn = { 1, 0.8, 0.2, 1 }, bad = { 1, 1, 1, 1 }, none = { 0.5, 0.5, 0.5, 0.35 },
  unknown = { 1, 1, 1, 0.55 }, waiting = { 1, 1, 1, 0.55 }, ready = { 1, 1, 1, 1 }, notready = { 1, 1, 1, 1 },
  silent = { 0.5, 0.5, 0.5, 0.6 }
}
-- The check columns: key in a row's cells, header icon (file id), tooltip title.
-- 10 Dec 2026: Classic icons (Flask of the Titans, a sharpening stone), and no rune columns on WoW Forever,
-- which has no augment or vantus runes.
local READY_COLUMNS = {}
for _, column in ipairs({
  { key = "rc", text = "RC", title = "Ready check answer" },
  { key = "flask", icon = "Interface\\Icons\\INV_Potion_62", title = "Flask or elixir" },
  { key = "food", icon = 136000, title = "Food" },
  { key = "weapon", icon = "Interface\\Icons\\INV_Stone_SharpeningStone_05", title = "Weapon enchant" },
  { key = "augment", icon = 4549099, title = "Augment rune", rune = true },
  { key = "vantus", icon = 4638737, title = "Vantus rune", rune = true },
  { key = "buffs", icon = 135987, title = "Raid buffs" },
}) do
  if not (column.rune and ns.consumableData and ns.consumableData.RUNES == false) then table.insert(READY_COLUMNS, column) end
end
local READY_STATUS_X = 146
local CELL_X, CELL_STEP, CELL_SIZE = 210, 24, 18
local DUR_X = CELL_X + #READY_COLUMNS * CELL_STEP + 2
local GEAR_X = DUR_X + 36
local WHY_X = GEAR_X + 42 -- "Equip." and "Ausr." are wider than "Gear"

local function readyTooltip(anchor, entry)
  if not GameTooltip or not entry then return end
  GameTooltip:SetOwner(anchor, "ANCHOR_RIGHT")
  GameTooltip:AddLine(ns.displayName(entry.name))
  GameTooltip:AddLine(L(ns.ready.LABEL[entry.status]), 1, 1, 1)
  for _, reason in ipairs(entry.reasons) do GameTooltip:AddLine("- " .. reason, 1, 0.82, 0.3) end
  local source = entry.source == "none" and L("nothing known yet") or (L("from") .. ": " .. entry.source)
  GameTooltip:AddLine(source, 0.6, 0.6, 0.6)
  GameTooltip:Show()
end

-- Officers: every guildmate's last shared gear check (Ready.lua's gearText), best item level first.
-- Clips one column line to `limit` characters with "...", keeping its colour code and never cutting a multi-byte character.
local function gearClip(line, limit)
  line = tostring(line or "")
  local color, body = line:match("^(|c%x%x%x%x%x%x%x%x)(.*)|r$")
  body = body or line
  if #body > limit then
    body = body:sub(1, limit - 3)
    while #body > 0 and body:byte(-1) >= 128 and body:byte(-1) < 192 do body = body:sub(1, -2) end
    if #body > 0 and body:byte(-1) >= 192 then body = body:sub(1, -2) end
    body = body .. "..."
  end
  return color and (color .. body .. "|r") or body
end
ui.gearClip = gearClip
local GEAR_LIMIT = { name = 24, level = 4, itemLevel = 6, problems = 36, seen = 12 }
local function buildGearPage(page)
  local intro = at(newLabel(page, "Each member's last gear check, shared by their own Guilded. Members without Guilded are not listed.", "GameFontHighlightSmall"), page, 0, 0)
  intro:SetWidth(PAGE_WIDTH)
  -- (9.3.4) Aligned columns: one text per column, one line per member, so the numbers line up.
  -- 9.5.4: wider Level and iLvl columns (the numbers showed as "53...") and no cut for the short columns.
  -- 9.6.10: a narrower name and level column give Problems 36 px more (it was cut off first).
  local x = { name = 0, level = 132, itemLevel = 180, problems = 244, seen = PAGE_WIDTH - 72 }
  local w = { name = 128, level = 44, itemLevel = 54, problems = PAGE_WIDTH - 244 - 78, seen = 70 }
  local justify = { name = "LEFT", level = "RIGHT", itemLevel = "RIGHT", problems = "LEFT", seen = "LEFT" }
  ui.gearRoom = w
  ui.gearMeasure = page:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  ui.gearMeasure:Hide()
  ui.gearHeaders = {}
  for key, text in pairs({ name = "Player", level = "Level", itemLevel = "iLvl", problems = "Problems", seen = "Last check" }) do
    local head = at(newLabel(page, text, "GameFontNormalSmall"), page, x[key], -34)
    head:SetWidth(w[key]); head:SetJustifyH(justify[key])
    ui.gearHeaders[key] = head
  end
  ui.gearColumns = {}
  for key in pairs(x) do
    local column = at(newLabel(page, "", "GameFontHighlightSmall"), page, x[key], -54)
    column:SetWidth(w[key]); column:SetJustifyH(justify[key])
    -- 9.5.5: word wrap stays on (off, the game draws only the first line of a multi-line text: the rows below the first lost their name,
    -- problems and time in 9.5.4). A line that is too long is clipped by gearClip below, so one member stays one line.
    if column.SetWordWrap then column:SetWordWrap(true) end
    -- 9.6.10: 4 px between members, the same in every column so the rows stay level (the list read as one dense block).
    if column.SetSpacing then column:SetSpacing(4) end
    ui.gearColumns[key] = column
  end
  ui.gearList = ui.gearColumns.name -- its height sets the scroll range
  -- A long problems line is cut by the column: hovering it shows every member's whole line.
  local hover = CreateFrame("Button", nil, page)
  hover:SetPoint("TOPLEFT", page, "TOPLEFT", x.problems, -34)
  hover:SetSize(w.problems, 200)
  hover:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  -- One member's problems per hover: the row under the cursor (the tooltip follows the mouse from row to row).
  local function rowUnderCursor(self)
    local count = ui.gearRowCount or 0
    local height = ui.gearList and ui.gearList.GetStringHeight and ui.gearList:GetStringHeight()
    if count == 0 or type(height) ~= "number" or height <= 0 or not GetCursorPosition or not self.GetTop then return nil end
    local _, cursorY = GetCursorPosition()
    local scale = self.GetEffectiveScale and self:GetEffectiveScale() or 1
    local top = self:GetTop()
    if type(cursorY) ~= "number" or type(top) ~= "number" or type(scale) ~= "number" or scale == 0 then return nil end
    local index = math.floor((top - 20 - cursorY / scale) / (height / count)) + 1 -- 20: the header line above the rows
    if index < 1 or index > count then return nil end
    return index
  end
  local function showRow(self)
    if not GameTooltip then return end
    local index = rowUnderCursor(self)
    local text = index and ui.gearFull and ui.gearFull[index]
    if self.shownRow == index and GameTooltip:GetOwner() == self then return end
    self.shownRow = index
    if not text then GameTooltip:Hide() return end
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    GameTooltip:AddLine(text, 1, 1, 1, true)
    GameTooltip:Show()
  end
  hover:SetScript("OnEnter", function(self) self.shownRow = nil; showRow(self) end)
  hover:SetScript("OnUpdate", function(self) if self:IsMouseOver() then showRow(self) end end)
  ui.gearHover = hover
  ui.gearEmpty = at(newLabel(page, "", "GameFontHighlightSmall"), page, 0, -40)
  ui.gearEmpty:SetWidth(PAGE_WIDTH)
end

local function buildReadyPage(page)
  ui.readySummary = at(newLabel(page, "", "GameFontNormal"), page, 0, 0)
  ui.readySummary:SetWidth(PAGE_WIDTH)
  ui.readyPage = 1
  at(newButton(page, L("Refresh"), 90, function() if ns.ready then refresh() end end), page, 0, -34)
  at(newButton(page, L("Ask everyone to check"), 170, function() if ns.ready then ns.ready.ask() end end), page, 94, -34)
  -- Posting writes in the group's chat, so it asks for a second click.
  local postButton = tip(at(newButton(page, L("Post to group chat"), 150), page, 268, -34), "Writes the ready summary in group chat. Click twice to confirm.")
  confirmClick(postButton, "Post to group chat", function() if ns.ready then ns.ready.post() end end)
  ui.readyPrev = at(newButton(page, "<", 32, function() ui.readyPage = math.max(1, (ui.readyPage or 1) - 1); refresh() end), page, PAGE_WIDTH - 170, -34)
  ui.readyPageLabel = at(newLabel(page, "", "GameFontHighlightSmall"), page, PAGE_WIDTH - 134, -40)
  ui.readyPageLabel:SetWidth(70)
  if ui.readyPageLabel.SetJustifyH then ui.readyPageLabel:SetJustifyH("CENTER") end
  ui.readyNext = at(newButton(page, ">", 32, function() ui.readyPage = (ui.readyPage or 1) + 1; refresh() end), page, PAGE_WIDTH - 60, -34)
  at(newLabel(page, L("Player"), "GameFontDisableSmall"), page, 0, -68)
  at(newLabel(page, L("Status"), "GameFontDisableSmall"), page, READY_STATUS_X, -68)
  -- Column headers: an icon (or RC) that says what the column is when hovered.
  ui.readyHeaders = {}
  for i, column in ipairs(READY_COLUMNS) do
    local header = CreateFrame("Frame", nil, page)
    header:SetWidth(CELL_SIZE)
    header:SetHeight(CELL_SIZE)
    at(header, page, CELL_X + (i - 1) * CELL_STEP, -64)
    if column.icon then
      local tex = header:CreateTexture(nil, "ARTWORK")
      tex:SetAllPoints(header)
      tex:SetTexture(column.icon)
    else
      local text = newLabel(header, column.text, "GameFontDisableSmall")
      text:SetPoint("CENTER", header, "CENTER", 0, 0)
    end
    if header.EnableMouse then header:EnableMouse(true) end
    header:SetScript("OnEnter", function(self)
      if not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_TOP")
      GameTooltip:AddLine(L(column.title))
      GameTooltip:Show()
    end)
    header:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    ui.readyHeaders[i] = header
  end
  at(newLabel(page, L("Dur"), "GameFontDisableSmall"), page, DUR_X, -68)
  at(newLabel(page, L("Gear"), "GameFontDisableSmall"), page, GEAR_X, -68)
  at(newLabel(page, L("Why"), "GameFontDisableSmall"), page, WHY_X, -68)
  ui.readyRows = {}
  for i = 1, READY_ROWS do
    local y = -86 - (i - 1) * 21
    -- One invisible hover area per row shows the full reasons.
    local hover = CreateFrame("Frame", nil, page)
    hover:SetWidth(PAGE_WIDTH)
    hover:SetHeight(20)
    at(hover, page, 0, y + 2)
    if hover.EnableMouse then hover:EnableMouse(true) end
    local row = {
      name = at(newLabel(page, "", "GameFontHighlight"), page, 0, y),
      status = at(newLabel(page, "", "GameFontHighlightSmall"), page, READY_STATUS_X, y - 1),
      dur = at(newLabel(page, "", "GameFontHighlightSmall"), page, DUR_X, y - 1),
      gear = CreateFrame("Frame", nil, page),
      why = at(newLabel(page, "", "GameFontHighlightSmall"), page, WHY_X, y - 1),
      cells = {}
    }
    row.name:SetWidth(READY_STATUS_X - 6)
    row.name:SetHeight(14)
    row.status:SetWidth(CELL_X - READY_STATUS_X - 2)
    row.dur:SetWidth(34)
    row.why:SetWidth(PAGE_WIDTH - WHY_X)
    row.why:SetHeight(14)
    -- One line each: a long reason is cut off here and shown in full when hovered.
    if row.why.SetWordWrap then row.why:SetWordWrap(false) end
    if row.name.SetWordWrap then row.name:SetWordWrap(false) end
    for c, column in ipairs(READY_COLUMNS) do
      local tex = page:CreateTexture(nil, "ARTWORK")
      tex:SetWidth(CELL_SIZE)
      tex:SetHeight(CELL_SIZE)
      at(tex, page, CELL_X + (c - 1) * CELL_STEP, y + 1)
      row.cells[column.key] = tex
    end
    row.gear:SetWidth(CELL_SIZE)
    row.gear:SetHeight(CELL_SIZE)
    at(row.gear, page, GEAR_X, y + 1)
    row.gearTex = row.gear:CreateTexture(nil, "ARTWORK")
    row.gearTex:SetAllPoints(row.gear)
    hover:SetScript("OnEnter", function(self) readyTooltip(self, row.entry) end)
    hover:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    ui.readyRows[i] = row
  end
  -- The buff buttons on one line, then the hint over the whole width under them (it was a five-line column beside the buttons).
  ui.readyHint = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, -86 - READY_ROWS * 21 - 36)
  ui.readyHint:SetWidth(PAGE_WIDTH)
  local bottom = -86 - READY_ROWS * 21 - 6
  at(newButton(page, L("Buff coverage"), 130, function() if ns.ready then ns.showCopyText(ns.ready.buffCoverageText(), L("Buff coverage")) end end), page, 0, bottom)
  -- 10 Dec 2026: who lacks which raid buff, told to the group or to each caster (RaidBuffStatus style). Chat needs a click.
  local reportButton = tip(at(newButton(page, L("Report buffs"), 130), page, 136, bottom), "Writes who lacks which raid buff in group chat. Click twice to confirm.")
  confirmClick(reportButton, "Report buffs", function() if ns.ready then ns.ready.reportBuffs() end end)
  local whisperButton = tip(at(newButton(page, L("Whisper casters"), 130), page, 272, bottom), "Whispers each priest, mage and druid who still needs their buff. Click twice to confirm.")
  confirmClick(whisperButton, "Whisper casters", function() if ns.ready then ns.ready.whisperCasters() end end)
end

local function readyTabOpen()
  local tab = ui.tabs[ui.currentTab or 0]
  return tab and tab.name == "Ready" and panel and panel:IsShown()
end

local function setCell(texture, state)
  if not texture then return end
  if not state then texture:Hide() return end
  texture:SetTexture(CELL_TEXTURE[state] or CELL_TEXTURE.unknown)
  local tint = CELL_TINT[state] or CELL_TINT.unknown
  texture:SetVertexColor(tint[1], tint[2], tint[3])
  texture:SetAlpha(tint[4])
  texture:Show()
end

local function classColor(class)
  local c = RAID_CLASS_COLORS and class and RAID_CLASS_COLORS[class]
  if c and c.colorStr then return "|c" .. ns.util.textHex(c.colorStr) end
  if c and c.r then
    local r, g, b = ns.util.textRGB(c.r, c.g, c.b)
    return string.format("|cff%02x%02x%02x", r * 255, g * 255, b * 255)
  end
  return ""
end

-- One line on the latest ready check: how many said yes, no, or nothing.
local function readyCheckLine(result)
  if not result.check then return "" end
  local yes, no, waiting = 0, 0, 0
  for _, entry in ipairs(result.rows) do
    local state = entry.cells and entry.cells.rc
    if state == "ready" then yes = yes + 1
    elseif state == "notready" then no = no + 1
    elseif state == "waiting" or state == "silent" then waiting = waiting + 1 end
  end
  local label = result.check.finished and L("Last ready check") or L("Ready check in progress")
  return string.format("%s: %d %s, %d %s, %d %s", label, yes, L("ready"), no, L("not ready"), waiting, L("no answer"))
end

local function refreshReady()
  if not ui.readySummary or not ns.ready then return end
  local result = ns.ready.collect()
  local pages = math.max(1, math.ceil(#result.rows / READY_ROWS))
  ui.readyPage = math.min(math.max(1, ui.readyPage or 1), pages)
  local summary = (result.inGroup and "" or (L("Not in a group: showing only you.") .. "  ")) .. ns.ready.summary(result)
  local checkLine = readyCheckLine(result)
  if checkLine ~= "" then summary = summary .. "\n" .. checkLine end
  ui.readySummary:SetText(summary)
  ui.readyPageLabel:SetText(string.format("%d / %d", ui.readyPage, pages))
  -- One page needs no arrows.
  for _, widget in ipairs({ ui.readyPrev, ui.readyPageLabel, ui.readyNext }) do if pages > 1 then widget:Show() else widget:Hide() end end
  local first = (ui.readyPage - 1) * READY_ROWS
  for i = 1, READY_ROWS do
    local row = ui.readyRows[i]
    local entry = result.rows[first + i]
    row.entry = entry
    if entry then
      local color = READY_COLORS[entry.status] or ""
      row.name:SetText(classColor(entry.class) .. ns.displayName(entry.name) .. "|r")
      row.status:SetText(color .. L(ns.ready.LABEL[entry.status]) .. "|r")
      row.why:SetText(table.concat(entry.reasons, ", "))
      local cells = entry.cells or {}
      for _, column in ipairs(READY_COLUMNS) do setCell(row.cells[column.key], cells[column.key]) end
      row.dur:SetText(cells.durability and (cells.durability .. "%") or "")
      setCell(row.gearTex, cells.gear)
    else
      row.name:SetText("")
      row.status:SetText("")
      row.why:SetText("")
      row.dur:SetText("")
      for _, column in ipairs(READY_COLUMNS) do setCell(row.cells[column.key], nil) end
      setCell(row.gearTex, nil)
    end
  end
  ui.readyHint:SetText((result.inRaid and L("It checks by itself when a ready check starts: every Guilded reports what it carries. Hover a row for details; a question mark means the game hides it.")
    or L("Flask and food are only required in a raid group."))
    .. "\n" .. L("? = not checked. It needs a group, and the game hides some buffs."))
  -- Keep it current while the page is open (people buff up, addons answer).
  if readyTabOpen() and not ui.readyTickPending and C_Timer then
    ui.readyTickPending = true
    C_Timer.After(3, function() ui.readyTickPending = false; if readyTabOpen() then refresh() end end)
  end
end

-- The Home page: what is going on right now, your standing and gear, whether
-- your data has reached Discord, and the few things worth pressing first.
local STATUS_WORD = { READY = "Ready", PARTIAL = "Partly ready", NOT_READY = "Not ready" }
local function statusWord(status) return L(STATUS_WORD[status] or tostring(status or "?")) end

local function heading(page, text, y)
  return at(newLabel(page, text, "GameFontNormal"), page, 0, y)
end

local function buildHomePage(page)
  ui.homeGreeting = at(newLabel(page, "", "GameFontNormalLarge"), page, 0, 0)
  ui.homeGreeting:SetWidth(PAGE_WIDTH)
  heading(page, L("Right now"), -36)
  ui.homeNow = at(newLabel(page, "", "GameFontHighlight"), page, 0, -54)
  ui.homeNow:SetWidth(PAGE_WIDTH)
  -- Everything below hangs from the text above it, so short pages leave no empty gap.
  local gearHeading = newLabel(page, L("Your gear check"), "GameFontNormal")
  gearHeading:SetPoint("TOPLEFT", ui.homeNow, "BOTTOMLEFT", 0, -16)
  ui.homeGear = newLabel(page, "", "GameFontHighlight")
  ui.homeGear:SetPoint("TOPLEFT", gearHeading, "BOTTOMLEFT", 0, -6)
  ui.homeGear:SetWidth(PAGE_WIDTH)
  local function below(widget, x, y)
    widget:ClearAllPoints()
    widget:SetPoint("TOPLEFT", ui.homeGear, "BOTTOMLEFT", x, y)
    return widget
  end
  ui.homeLinks = {}
  local function link(name, label, x, y, width, hint)
    ui.homeLinks[name] = tip(below(newButton(page, label, width, function() ui.selectTabByName(name) end, 30), x, y), hint)
    return ui.homeLinks[name]
  end
  link("Me", "My character", 0, -18, 170, "Your gear check and attunements.")
  link("Dungeons", "Dungeons", 178, -18, 170, "Your dungeon runs and the guild's dungeon boards.")
  link("Standings", "Standings", 356, -18, 170, "The guild's EP and GP, and each raid core's.")
  -- The Calendar page is an officer page: everybody else gets the raid sign-up (refreshHome sets the label).
  local raids = link("Calendar", "Calendar", 0, -56, 170, nil)
  raids:SetScript("OnClick", function() ui.selectTabByName(ui.homeRaidsPage or "Calendar") end)
  tip(raids, function()
    return ui.homeRaidsPage == "Signups" and "Sign up for raids, with role counts." or "Read the guild calendar and make the Discord raids' events in it."
  end)
  link("Layer invite", "Change layer", 178, -56, 170, "Ask guildmates on your continent to invite you, so you land on their layer.")
  -- 10.4.0: the way into the setup, until it is finished (refreshHome shows it and picks which one).
  local setup = link("Setup", "Finish setup", 356, -56, 170, nil)
  setup:SetScript("OnClick", function()
    if ui.homeSetup == "leader" and ns.leaderSetup then ns.leaderSetup.open()
    elseif ns.firstRunSetup then ns.firstRunSetup.open() end
  end)
  tip(setup, function()
    return ui.homeSetup == "leader" and "Four short steps: the Discord bot, the loot rule, the first raid night and a line for your guild."
      or "Opens the setup window where you left it."
  end)
  setup:Hide()
  -- 9.5.4: the raid core, raid and loot buttons left Home (they stay under Raids and Officer).

  -- Linking to Discord, in the open: the Windows app does it in one step; a name sent to the bot is the fallback (no code box since November 2026).
  ui.linkWidgets = {}
  local function linkWidget(widget) table.insert(ui.linkWidgets, widget) return widget end
  linkWidget(below(newLabel(page, "Link to Discord", "GameFontNormal"), 0, -100))
  if ns.companionLink then
    linkWidget(tip(below(newButton(page, "Get the companion", 170, function() ns.companionLink.openCopyWindow() end, 24), PAGE_WIDTH - 170, -96), "Opens a box with the download link to copy (Ctrl+C). The game cannot open web pages."))
  end
  ui.linkStatus = below(newLabel(page, "", "GameFontHighlightSmall"), 0, -120)
  -- The scrolled page shows 574 px of the 582 (the scroll bar's margin): full-width text stops 16 px short of the edge.
  local HOME_WIDTH = PAGE_WIDTH - 16
  ui.linkStatus:SetWidth(HOME_WIDTH)
  local howTo = linkWidget(newLabel(page,
    "Easiest: install the Guilded Windows app (steps below). It syncs by itself, no sign-in needed. No app? Send the bot your character's full name in a Discord message; it is confirmed at the next sync.",
    "GameFontDisableSmall"))
  -- Under the status line, wherever its (translated, possibly two-line) text ends, never at a fixed height.
  howTo:SetPoint("TOPLEFT", ui.linkStatus, "BOTTOMLEFT", 0, -6)
  howTo:SetWidth(HOME_WIDTH)

  -- Get the companion (8.5.0): links to copy, since an addon cannot open a web page.
  if ns.companionLink then
    linkWidget(below(newLabel(page, L("Get the Windows companion (select a link, Ctrl+C):"), "GameFontNormal"), 0, -204))
    -- One under the other, each as wide as the page: the direct link (62 characters) did not fit beside the short one.
    ui.companionBoxes = {
      linkWidget(below(copyBox(page, ns.companionLink.SHORT, HOME_WIDTH - 12), 6, -224)),
      linkWidget(below(copyBox(page, ns.companionLink.DIRECT, HOME_WIDTH - 12), 6, -248)),
    }
    local steps = linkWidget(below(newLabel(page, table.concat(ns.companionLink.steps(), "\n"), "GameFontHighlightSmall"), 0, -280))
    steps:SetWidth(HOME_WIDTH)
    steps:SetJustifyH("LEFT")
  end
end

-- Sidebar order: pages are grouped under these headings.
-- The five member tabs of 9.2 (and Settings). The active one expands to its pages in the sidebar. Pages of the
-- guild window show here as link buttons; the officer pages stay in the guild window until the Officer tab.
-- 9.6.10 (owner, 12 December 2026, "full regroup"): what you play first (Home, Guild, Dungeons, Raids, Crafting, Layer),
-- then the guild's admin and Guilded's own settings below a gap.
local GROUPS = { "Home", "Guild", "Dungeons", "Raids", "Crafting", "Layer", "Officer", "Settings" }
local GROUP_GAP_BEFORE = { Officer = 14 }
-- Guild is one page: its sections are a row of buttons at the top of the content (the pages keep their own
-- frames), not entries in the sidebar. Crafting is a single page of its own (9.2).
-- 9.3: every group with more than one page does this (Home, Guild, Raids, Officer), so the sidebar never changes under the
-- cursor when a section opens. Crafting, Dungeons and Settings have one page each.
local SECTION_ROW = { Home = true, Guild = true, Dungeons = true, Raids = true, Officer = true }
-- The section buttons are as wide as their text (capped); a row that would pass the page width wraps to a
-- second line. The page itself starts at -66, below two lines (12 + 22 high, then 24 per extra line).
local SECTION_Y, SECTION_LINE, SECTION_GAP, SECTION_MAX = 12 + TOP_PAD, 24, 6, 200
-- The window's - / + / close buttons sit at the top right, over the first line of the row: that line ends
-- before them (reserved width), later lines run the full page width.
local SECTION_FIRST_LINE_RESERVE = 90 -- clear of the - / + / close buttons (the page is 574 px wide now)
local function sectionWidth(text)
  return math.min(SECTION_MAX, math.max(60, #text * 7 + 20))
end
-- Used only when a row would need a third line (a long translation), which would run into the page.
local function compactSectionWidth(text)
  return math.min(SECTION_MAX, math.max(50, #text * 6 + 16))
end
-- Pure: where each button of the row goes ({ x, line, width }) and the last line used. A line that would pass the page width wraps.
local function planSectionRow(texts, widthOf)
  local plan, x, line = {}, nil, 0
  for _, text in ipairs(texts) do
    local width = widthOf(text)
    local room = PAGE_WIDTH - (line == 0 and SECTION_FIRST_LINE_RESERVE or 0)
    if x and x > 0 and x + width > room then x = 0; line = line + 1 end
    x = x or 0
    plan[#plan + 1] = { x = x, line = line, width = width }
    x = x + width + SECTION_GAP
  end
  return plan, line
end
-- (9.3.4) A row that needs two lines is split evenly (3 + 3), not 5 + 1 with one button alone below the others: the split
-- that fits both lines (the first one ends before the window's buttons) with the smallest longer line. nil when none fits.
local function balanceSectionRow(texts, widthOf)
  local best, bestLongest
  for cut = 1, #texts - 1 do
    local one, two = 0, 0
    for i, text in ipairs(texts) do
      local w = widthOf(text) + SECTION_GAP
      if i <= cut then one = one + w else two = two + w end
    end
    one, two = one - SECTION_GAP, two - SECTION_GAP
    if one <= PAGE_WIDTH - SECTION_FIRST_LINE_RESERVE and two <= PAGE_WIDTH and (not best or math.max(one, two) < bestLongest) then
      best, bestLongest = cut, math.max(one, two)
    end
  end
  if not best then return nil end
  local plan, x = {}, 0
  for i, text in ipairs(texts) do
    local width = widthOf(text)
    if i == best + 1 then x = 0 end
    plan[#plan + 1] = { x = x, line = i <= best and 0 or 1, width = width }
    x = x + width + SECTION_GAP
  end
  return plan
end
ns.layoutMath.balanceSectionRow = balanceSectionRow
ns.layoutMath.sectionWidth, ns.layoutMath.compactSectionWidth = sectionWidth, compactSectionWidth
local function buildRosterAdminPage(page)
  local info = at(newLabel(page, "Change guild ranks and notes in bulk: paste a list of actions, preview the changes, then confirm.", "GameFontHighlightSmall"), page, 0, 0)
  info:SetWidth(PAGE_WIDTH - 8)
  local b = newButton(page, "Open roster admin", 170, function() if ns.openRosterAdmin then ns.openRosterAdmin() end end)
  at(b, page, 0, -36)
end
-- Officer tools (7.5.0): each button runs the same thing as its /guilded command.
local OFFICER_TOOLS = {
  { "Guild event log", "guildlog", { "copy" } },
  { "Prospects", "recruit", { "copy" } },
  { "Guild bank", "gbank", { "copy" } },
  { "Check pugs in my group", "pugcheck", { "now" } },
  { "Import softres.it", "import", { "softres" } },
  { "Import That's My BiS", "import", { "tmb" } }
}
local function buildOfficerToolsPage(page)
  local buttons = {}
  local function place(text, onClick)
    local i = #buttons + 1
    buttons[i] = newButton(page, text, 220, onClick)
    buttons[i]:SetPoint("TOPLEFT", ((i - 1) % 2) * 230, -12 - math.floor((i - 1) / 2) * 38)
    return buttons[i]
  end
  for _, def in ipairs(OFFICER_TOOLS) do
    local command, args = def[2], def[3]
    place(def[1], function()
      local handler = ns.commandHandlers and ns.commandHandlers[command]
      if handler then handler(args) end
    end)
  end
  -- Who runs which version (AddonCheck.lua): a view of this page with a way back, so the Officer row of tabs stays on one line.
  local check = ns.addonCheck
  if not check then return end
  local view, back
  function ui.showVersions(on)
    if on and not view then
      view = at(CreateFrame("Frame", nil, page), page, 0, -34)
      view:SetSize(PAGE_WIDTH, check.HEIGHT)
      view:Hide()
      check.buildPage(view, { newLabel = newLabel, newButton = newButton, tip = tip, at = at, width = PAGE_WIDTH, action = ui.addPageAction })
      back = at(newButton(page, "Back", 90, function() ui.showVersions(false) end), page, 0, 0)
    end
    ui.versionsOpen = on
    for _, b in ipairs(buttons) do if on then b:Hide() else b:Show() end end
    if on then view:Show(); back:Show() elseif view then view:Hide(); back:Hide() end
    ui.updateGuildScroll()
  end
  tip(place("Who runs which version", function() ui.showVersions(true) end),
    "Which Guilded version each guildmate runs, the old ones first, and when it was last heard.")
end
-- Info and data (9.1): the status and switch commands that used to be slash-only, one button each.
-- Each button runs the same handler as its /guilded command. Commands that need an argument
-- (drop <item>, price <item> <GP>, bid, debug) stay slash-only: docs/ADDON_SLASH_ONLY_COMMANDS.md.
local INFO_TOOLS = {
  { "Who runs which version", "peers", {}, "Which guildmates run which Guilded version (this session)." },
  { "Data relay status", "relay", {}, "Which guildmate's companion carries your data to Discord, and how old it is." },
  { "Guildmate professions", "professions", {}, "What guildmates have shared about their professions." },
  { "Saved names check", "names", {}, "Saved entries still filed under a first name shared by several characters." },
  { "Postmatch capture status", "bgcapture", {}, "Status of your own battleground postmatch capture." },
  { "Sync EP/GP history now", "ledgersync", { "now" }, "Asks guild officers and guildmates for EP/GP history." },
  { "Ask an officer for data", "bridge", { "refresh" }, "Requests core and raid data from an online officer." },
  { "Interface options", "options", {}, "Opens Guilded's page in the game's options." },
  { "Daily digest on", "digest", { "on" }, "Show what changed since your last login, once at login." },
  { "Daily digest off", "digest", { "off" }, "Stop the login digest." },
  { "Main names in chat on", "chattags", { "on" }, "Show an alt's main name in guild and officer chat." },
  { "Main names in chat off", "chattags", { "off" }, "Stop showing main names in chat." },
  { "My bank requests", "gbank", { "requests" }, "Your guild bank requests and what officers did with them. Ask with /guilded gbank request <item>." },
  { "Guild bank low stock", "gbank", { "low" }, "Guild bank items below the minimum officers set." },
}
local INFO_OFFICER_TOOLS = {
  { "Invite queue", "invites", {}, "Players waiting for a guild invite, one click each." },
  { "Ready to promote", "promote", {}, "Who is ready to promote, one click each." },
  { "Auto-invite status", "autoinvite", { "status" }, "Whether whispering a phrase invites players." },
  { "Pending loot rolls", "lootroll", {}, "Soft-reserve rolls waiting to be awarded." },
  { "Consumables check", "consumes", { "scan" }, "Who in your group is missing a flask, elixir or food." },
}
-- Settings > Advanced (9.2): what used to be the "Info and data" page plus the developer tools. Closed by
-- default; Settings has an "Advanced..." button and this view has "Back". Personal switches come first, then
-- what concerns other guildmates, then (officers only) the officer buttons, speed report, GRM import and tests.
local PERSONAL_COMMANDS = { digest = true, chattags = true }
-- The call-for-help alert block of the Advanced view is this tall (label, button row, two checks, status line).
local CALL_ALERT_HEIGHT = 104
ui.callAlertHeight = CALL_ALERT_HEIGHT

local function buildInfoPage(page)
  local scroll = ns.skinned("scrollBar", CreateFrame("ScrollFrame", nil, page, "UIPanelScrollFrameTemplate"))
  scroll:SetPoint("TOPLEFT", page, "TOPLEFT", 0, -34)
  scroll:SetPoint("BOTTOMRIGHT", page, "BOTTOMRIGHT", -24, 24)
  local child = CreateFrame("Frame", nil, scroll)
  child:SetWidth(PAGE_WIDTH - 24)
  scroll:SetScrollChild(child)
  local y = 0
  local function heading(text, officer)
    local label = newLabel(child, text, "GameFontNormal")
    label:SetPoint("TOPLEFT", child, "TOPLEFT", 0, y)
    if officer then officerOnly(label) end
    y = y - 22
  end
  local function place(list, officer)
    local first, second = {}, {}
    for i, def in ipairs(list) do
      local b = newButton(child, def[1], 220, function()
        local handler = ns.commandHandlers and ns.commandHandlers[def[2]]
        if handler then handler(def[3]) end
      end)
      b:SetPoint("TOPLEFT", child, "TOPLEFT", ((i - 1) % 2) * 230, y - math.floor((i - 1) / 2) * 34)
      tip(b, def[4])
      if officer then officerOnly(b) end
      if i % 2 == 1 then first[#first + 1] = b else second[#second + 1] = { b, y - math.floor((i - 1) / 2) * 34 } end
    end
    -- The second column starts after the widest button of the first (longer in French, German and Spanish).
    local function columns()
      local widest = 220
      for _, b in ipairs(first) do local wide = b:GetWidth(); widest = math.max(widest, type(wide) == "number" and wide or 0) end
      for _, entry in ipairs(second) do entry[1]:ClearAllPoints(); entry[1]:SetPoint("TOPLEFT", child, "TOPLEFT", math.ceil(widest) + 10, entry[2]) end
    end
    columns(); relays[#relays + 1] = columns
    y = y - math.ceil(#list / 2) * 34 - 8
  end
  -- Personal switches (daily digest, main names in chat) live on the Settings page itself.
  local guildmates = {}
  for _, def in ipairs(INFO_TOOLS) do if not PERSONAL_COMMANDS[def[2]] then table.insert(guildmates, def) end end
  -- Call for help alerts (how a guildmate's call reaches you): window, chat line or off, sound, quiet in combat.
  if ui.callAlertBlock then ui.callAlertBlock(child, y); y = y - CALL_ALERT_HEIGHT end
  heading("Guildmates and data")
  place(guildmates, false)
  heading("Officer", true)
  place(INFO_OFFICER_TOOLS, true)
  place({
    { "Speed report", "perf", { "copy" }, "How much traffic and time the addon uses." },
  }, true)

  -- Developer tools (/guilded sim): a pretend raid with fake players, to learn the tools alone.
  local devLabel = forModule("sim", newLabel(child, "Developer tools: test raids with fake players (saved tests can sync to Discord)", "GameFontDisableSmall"), true)
  devLabel:SetPoint("TOPLEFT", child, "TOPLEFT", 0, y)
  y = y - 22
  local tests = {
    { "Start test raid", "sim start", "A test raid with fake players; bosses and loot work like a real one." },
    { "Fake bids", "sim bids", "Fake players bid on the item open for GP bids." },
    { "Fake council answers", "sim council", "Fake players answer the open loot council or priority item." },
    { "Test dungeon run", "sim dungeon", "A finished dungeon run with fake players, for the Dungeons page." },
    { "End test raid", "sim end", "Ends the test raid." },
  }
  -- The practice raid keeps everything on this PC: it stands first.
  local practice = tip(newButton(child, "Practice raid", 136, function() run("practice") end), "A pretend raid on the real pages, alone or with your group. Nothing of it is saved or sent to Discord.")
  practice:SetPoint("TOPLEFT", child, "TOPLEFT", 0, y)
  y = y - 26
  for i, test in ipairs(tests) do
    local b = forModule("sim", tip(newButton(child, test[1], 136, function() run(test[2]) end), test[3]), true)
    b:SetPoint("TOPLEFT", child, "TOPLEFT", ((i - 1) % 3) * 142, y - math.floor((i - 1) / 3) * 26)
  end
  local clearTests = forModule("sim", tip(newButton(child, "Clear test data", 136), "Deletes every test raid and test dungeon run from this PC. Click twice to confirm."), true)
  clearTests:SetPoint("TOPLEFT", child, "TOPLEFT", 284, y - 26)
  confirmClick(clearTests, "Clear test data", function() run("sim clear") end)
  y = y - 60

  child:SetHeight(-y + 24)
  enableWheel(scroll, function() return scrollRange(-y + SCROLL_PADDING, scroll:GetHeight()) end)
  ui.advancedScroll = scroll
  return scroll
end
-- The Rosteradmin button above goes through a command, like every other button here.
ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["rosteradmin"] = ns.commandHandlers["rosteradmin"] or function()
  if ns.openRosterAdmin then ns.openRosterAdmin() end
end

-- Call for help alerts, a block of the Settings page: the same switches as /guilded sos alert|sound|quiet|mute.
ui.callAlertBlock = function(page, top)
  at(newLabel(page, "Call for help alerts", "GameFontNormalSmall"), page, 0, top)
  local modes = { { "toast", "Window" }, { "chat", "Chat line" }, { "off", "Off" } }
  ui.callAlertButtons = {}
  for i, m in ipairs(modes) do
    ui.callAlertButtons[i] = at(newButton(page, m[2], 86, function()
      run("sos alert " .. m[1])
      if ui.refreshCallAlerts then ui.refreshCallAlerts() end
    end), page, (i - 1) * 90, top - 16)
  end
  ui.callAlertSound = at(newCheck(page, "Play a sound"), page, 0, top - 44)
  ui.callAlertSound:SetScript("OnClick", function(self)
    run("sos sound " .. (self:GetChecked() and "on" or "off"))
  end)
  ui.callAlertQuiet = at(newCheck(page, "Quiet in combat: a chat line and a small icon, silent after combat too"), page, 0, top - 68)
  ui.callAlertQuiet:SetScript("OnClick", function(self)
    run("sos quiet " .. (self:GetChecked() and "on" or "off"))
  end)
  tip(at(newButton(page, "Mute 10 min", 110, function() run("sos mute") end), page, 290, top - 16), "No call windows for 10 minutes (this session only).")
  tip(at(newButton(page, "Reset", 60, function() run("sos reset") end), page, 404, top - 16), "Put the call window back at its default place. Drag its title to move it.")
  ui.refreshCallAlerts = function()
    local cfh = ns.callForHelp
    if not (cfh and cfh.alertMode) then return end
    local mode = cfh.alertMode()
    ui.callAlertSound:SetChecked(cfh.sound())
    ui.callAlertQuiet:SetChecked(cfh.quiet())
    -- The chosen way stays lit (a loose line under the block named it).
    for i, m in ipairs(modes) do
      if m[1] == mode then ui.callAlertButtons[i]:LockHighlight() else ui.callAlertButtons[i]:UnlockHighlight() end
    end
  end
  page:HookScript("OnShow", function() ui.refreshCallAlerts() end)
end

-- Settings (9.2): one page. The general view holds the switches, announcements, window size, companion links
-- and modules; "Advanced..." swaps it for the advanced view (info and data, developer tools), "Back" returns.
local function buildSettingsPage(page)
  local general = CreateFrame("Frame", nil, page)
  general:SetAllPoints(page)
  buildGeneralSettings(general)
  local advanced = CreateFrame("Frame", nil, page)
  advanced:SetAllPoints(page)
  buildInfoPage(advanced)
  tip(at(newButton(advanced, "Back to settings", 170, function() if ui.showAdvanced then ui.showAdvanced(false) end end), advanced, 0, 0), "Closes the advanced view.")
  settleRows(general); settleRows(advanced)
  if ui.advancedScroll and ui.advancedScroll.GetScrollChild then settleRows(ui.advancedScroll:GetScrollChild()) end
  advanced:Hide()
  general:Show()
  ui.settingsGeneral, ui.settingsAdvanced = general, advanced
  ui.showAdvanced = function(on)
    if on then general:Hide(); advanced:Show() else advanced:Hide(); general:Show() end
  end
  page:HookScript("OnShow", function() ui.showAdvanced(false) end)
  if general.HookScript then general:HookScript("OnShow", function() if ui.refreshQuick then ui.refreshQuick() end end) end
end

-- Dungeons (9.6.8, owner 11 December 2026): the runs and boards are a page of the Guilded window, so a click on
-- Dungeons never leaves the window. The same page still lives in the game's group finder (the minimap menu, /gdg):
-- its "< Guilded" button comes back here, and this page's More menu has "Open in group finder".
-- 9.6.10 (owner, 12 December 2026): the guild's dungeon board is a page of Guild, and Dungeons keeps your own season and
-- runs. The three pages share the one dungeons pane: the page that opens takes it and locks it on its tab, and the
-- window's section row replaces the pane's own tab buttons.
local function buildDungeonPane(key)
  return function(page)
    local panelView = ns.dungeonScorePanel
    if panelView and panelView.embed then
      local pane = panelView.embed(page, PAGE_WIDTH, PANEL_HEIGHT - 110)
      -- The pane hides itself when the dungeon modules are off: this line says why instead of an empty page.
      local off = at(newLabel(page, L("The dungeons window is turned off. /guilded modules on dungeon turns it on."), "GameFontHighlight"), page, 0, 0)
      off:SetWidth(PAGE_WIDTH)
      off:SetJustifyH("LEFT")
      -- The pane's own title row is hidden when locked: its tab row (with More) becomes the page's first line, so the
      -- pane moves up into the gap above the page. Fresh-install test (22 December 2026): never further than that
      -- gap. A two-line section row (Guild: Role grades and Duels on the second line) ends lower, and the pane, which
      -- takes mouse clicks, used to cover its second line, so those two buttons did nothing while Dungeon board was open.
      local function place()
        if type(pane.ClearAllPoints) ~= "function" then return end
        if type(pane.GetParent) == "function" and pane:GetParent() ~= page then return end
        local lift = 0
        if type(pane.lockTab) == "function" then
          lift = 30
          local lines = ui.sectionLines or 0
          local top = ui.pageTop or (ui.pageTopFor and ui.pageTopFor(nil))
          if lines > 0 and type(top) == "number" then
            local rowBottom = SECTION_Y + 22 + SECTION_LINE * (lines - 1)
            lift = math.max(0, math.min(30, top - rowBottom - 2))
          end
        end
        pane:ClearAllPoints()
        pane:SetPoint("TOPLEFT", page, "TOPLEFT", 0, lift)
        page.paneLift = lift
      end
      -- The window lays out its section row after the page is shown, then places the page top: place the pane again then.
      page.placePane = place
      page:HookScript("OnShow", function()
        if type(pane.SetParent) == "function" then pane:SetParent(page) end
        place()
        pane:Show()
        if type(pane.lockTab) == "function" then pane.lockTab(key) elseif type(pane.setTab) == "function" then pane.setTab(key) end
        pane:Refresh()
        if pane:IsShown() then off:Hide() else off:Show() end
      end)
      return
    end
    local intro = at(newLabel(page, L("Your dungeon runs, your season score and the guild's dungeon boards open in their own window."), "GameFontHighlight"), page, 0, 0)
    intro:SetWidth(PAGE_WIDTH)
    intro:SetJustifyH("LEFT")
    tip(at(newButton(page, "Open dungeons window", 200, function()
      if ns.dungeonScorePanel then ns.dungeonScorePanel.open("run") end
    end, 30), page, 0, -52), "Opens the Guilded dungeons page in the game's group finder.")
  end
end
local buildDungeonsPage = buildDungeonPane("season")

-- 9.6.10: the page's own action buttons sit in one bar at the bottom right of the window, the first one rightmost, shown
-- with their page. The button leaves the page (a scrolled page would clip it) and belongs to the window.
local function addPageAction(page, b)
  if not (panel and page and b) then return b end
  ui.pageActions = ui.pageActions or {}
  local list = ui.pageActions[page]
  if not list then
    list = {}
    ui.pageActions[page] = list
    page:HookScript("OnShow", function() for _, x in ipairs(list) do x:Show() end end)
    page:HookScript("OnHide", function() for _, x in ipairs(list) do x:Hide() end end)
  end
  local previous = list[#list]
  list[#list + 1] = b
  if b.SetParent then b:SetParent(panel) end
  b:ClearAllPoints()
  if previous then b:SetPoint("RIGHT", previous, "LEFT", -6, 0)
  else b:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -24 - RIGHT_PAD, 16) end
  if not (page.IsShown and page:IsShown()) then b:Hide() end
  return b
end
ui.addPageAction = addPageAction

local TAB_DEFS = {
  { name = "Home", hint = "what is going on, and your data", group = "Home", build = buildHomePage },
  { name = "Guild overview", hint = "classes and levels of the whole guild at a glance", group = "Guild", build = function(page) if ns.guildOverview and ns.guildOverview.buildPage then ns.guildOverview.buildPage(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH, action = addPageAction }) end end },
  { name = "Crafting", label = "Crafting", hint = "find a crafter and request an item, crafting requests, your professions", group = "Crafting", module = "recipes", build = buildCraftingPage },
  { name = "Me", label = "My character", hint = "your gear check and attunements", group = "Home", usesPlayer = true, build = buildMePage },
  { name = "Open raids", hint = "find a raid with room for you", group = "Raids", build = buildPublicRaidsPage },
  { name = "Layer invite", hint = "ask guildmates on your continent to invite you onto their layer", group = "Layer", build = function(page) if ns.layerInvite and ns.layerInvite.buildPage then ns.layerInvite.buildPage(page, { newLabel = newLabel, newButton = newButton, newCheck = newCheck, tip = tip, at = at, width = PAGE_WIDTH }) end end },
  { name = "Standings", group = "Guild", usesPlayer = true, build = buildStandingsPage },
  { name = "Dungeon board", hint = "the guild's dungeon season ranking, this month or this week", group = "Guild", available = function() return ns.dungeonScorePanel ~= nil end, build = buildDungeonPane("board") },
  { name = "Role grades", hint = "the guild's best tanks, healers and DPS this season", group = "Guild", available = function() return ns.dungeonStats ~= nil and ns.dungeonStats.buildRolePage ~= nil end, build = function(page) if ns.dungeonStats and ns.dungeonStats.buildRolePage then ns.dungeonStats.buildRolePage(page, { newLabel = newLabel, at = at, width = PAGE_WIDTH }) end end },
  { name = "Gear", hint = "item level and missing enchants per member", group = "Officer", officer = true, build = buildGearPage },
  { name = "Ready", hint = "who is ready for the raid", group = "Raids", leader = true, build = buildReadyPage },
  { name = "Raid loot", label = "Loot list", hint = "who won what in this raid, with the rolls", group = "Raids", available = function() return ns.raidLoot ~= nil and ns.raidLoot.available() end, build = function(page) if ns.raidLoot and ns.raidLoot.buildPage then ns.raidLoot.buildPage(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH, action = addPageAction }) end end },
  { name = "Reserves", hint = "soft reserves for the raid", group = "Raids", module = "reserve", lootModes = { RESERVE = true }, usesPlayer = true, build = buildReservePage },
  { name = "Signups", label = "Raid sign-up", hint = "sign up for raids, with role counts", group = "Raids", module = "raidsignup", build = function(page) if ns.raidSignup and ns.raidSignup.buildPage then ns.raidSignup.buildPage(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH }) end end },
  { name = "Calendar", group = "Officer", module = "calendar", officer = true, build = buildCalendarPage },
  { name = "Raid", hint = "run a raid: start, bosses, attendance", group = "Raids", officer = true, usesPlayer = true, build = buildRaidPage },
  { name = "EPGP", label = "Admin", hint = "award EP and GP", group = "Officer", officer = true, usesPlayer = true, build = buildEpgpPage },
  { name = "Local guild", group = "Officer", officer = true, build = buildLocalGuildPage },
  { name = "Roster admin", label = "Roster", hint = "change guild ranks and notes in bulk", group = "Officer", officer = true, build = buildRosterAdminPage,
    link = function() if ns.openRosterAdmin then ns.openRosterAdmin() end end },
  { name = "Officer tools", label = "Tools", hint = "guild log, prospects, guild bank, imports", group = "Officer", officer = true, build = buildOfficerToolsPage },
  { name = "Loot", hint = "bids and loot", group = "Raids", lootModes = { EPGP = true }, officer = true, usesPlayer = true, build = buildLootPage },
  { name = "Council", hint = "loot council: BiS / upgrade / off-spec answers", group = "Raids", module = "council", lootModes = { COUNCIL = true, PRIORITY = true, MS_OS_PLUS1 = true },
    byMode = { MS_OS_PLUS1 = { "MS > OS +1", "main spec before off-spec, then the fewest +1, then a roll" }, PRIORITY = { "Priority loot", "set prices: the highest PR that wants it gets it" } }, officer = true, usesPlayer = true, build = buildCouncilPage },
  { name = "Dungeons", label = "My season", hint = "your season score and your best run per dungeon", group = "Dungeons", available = function() return ns.dungeonScorePanel ~= nil end, build = buildDungeonsPage },
  { name = "Dungeon runs", label = "Runs", hint = "the run being recorded now and your recent runs", group = "Dungeons", available = function() return ns.dungeonScorePanel ~= nil end, build = buildDungeonPane("run") },
  { name = "Guild groups", label = "Groups", hint = "the guild's open groups from Discord and the phone: join or leave", group = "Dungeons", module = "groupfinder", build = function(page) if ns.groupFinder and ns.groupFinder.buildPage then ns.groupFinder.buildPage(page, { newLabel = newLabel, newButton = newButton, newEdit = newEdit, newCheck = newCheck, at = at, width = PAGE_WIDTH }) end end },
  { name = "Group finder", hint = "the same dungeons page in the game's group finder", group = "Dungeons", available = function() return ns.dungeonScorePanel ~= nil and ns.dungeonScorePanel.open ~= nil end,
    build = buildDungeonPane("season"),
    link = function() if ns.dungeonScorePanel and ns.dungeonScorePanel.open then ns.dungeonScorePanel.open("season") end end },
  { name = "Duels", hint = "guild duel leaderboard", group = "Guild", module = "duels", build = function(page) if ns.duels and ns.duels.buildPage then ns.duels.buildPage(page, { newLabel = newLabel, at = at, width = PAGE_WIDTH }) end end },
  { name = "Hardcore", hint = "the guild's fallen, and who is longest alive", group = "Guild", module = "hardcore", available = function() return ns.graveyard ~= nil and ns.graveyard.visible() end, build = function(page) if ns.graveyard and ns.graveyard.buildPage then ns.graveyard.buildPage(page, { newLabel = newLabel, newButton = newButton, at = at, width = PAGE_WIDTH, action = addPageAction }) end end },
  { name = "Tools", label = "Settings", hint = "switch parts on or off, announcements, diagnostics, advanced", group = "Settings", build = buildSettingsPage }
}

-- ---------------------------------------------------------------------
-- Refresh: rank-based visibility plus current state in the labels
-- ---------------------------------------------------------------------

local function standingsRows(core)
  local db = ns.getDb and ns.getDb()
  local rows, names = {}, {}
  if core then
    for _, member in ipairs(core.roster or {}) do names[member.name] = true end
  else
    for name in pairs(db and db.standings and db.standings.players or {}) do names[name] = true end
    if ns.isInGameOnly and ns.isInGameOnly() then
      for name in pairs(db and db.epgp or {}) do names[name] = true end
    end
  end
  for name in pairs(names) do
    -- 9.6.10: a character the roster marks as gone (left or removed) is not listed in the guild-wide view; its ledger is kept.
    local seen = not core and db and db.roster and db.roster[ns.normalizeName(name)]
    if not (type(seen) == "table" and seen.inGuild == false) then
      local row = ns.effectiveStanding(name, core and core.pool and core.id or nil)
      table.insert(rows, { name = name, row = row })
    end
  end
  table.sort(rows, function(a, b)
    if a.row.pr ~= b.row.pr then return a.row.pr > b.row.pr end
    return a.name < b.name
  end)
  return rows
end

local selectTab
local updateGuildScroll
-- Pages that only read: the save block ("Unsent changes / Send to Discord" for a linked officer, else "Local changes / Save my addon data") is hidden there.
local READ_ONLY_PAGES = { ["Open raids"] = true, Calendar = true }
function ui.updateGuildScroll() updateGuildScroll() end
-- Long pages scroll inside the window; the rest sit on the window directly.
local SCROLLED_PAGES = { Standings = true, Gear = true, EPGP = true, ["Local guild"] = true, ["Roster admin"] = true,
  ["Officer tools"] = true, Calendar = true, Crafting = true, ["Layer invite"] = true, Home = true, Raid = true }

local function clock(seconds)
  seconds = math.max(0, math.floor(seconds or 0))
  return string.format("%d:%02d", math.floor(seconds / 60), seconds % 60)
end

-- Officer tabs are for officers; leader tabs also for the leader or an assistant of the group.
local function tabAllowedFor(tab, officer)
  if officer then return true end
  if tab.leader then return ns.ready ~= nil and ns.ready.canView() end
  return not tab.officer
end

-- A tab tied to specific loot systems (Reserves, Council) only clutters the window when the
-- raid actually being run uses a different one. Fails open (shows the tab) if the mode can't
-- be read yet, same as everything else that reads ns.loot.mode().
-- The page's name and what it is for, in the picked core's own way of giving loot.
local function modeWords(tab)
  return tab.byMode and ns.loot and ns.loot.mode and tab.byMode[ns.loot.mode() or ""] or nil
end
local function tabLabel(tab) local own = modeWords(tab); return L(own and own[1] or tab.label or tab.name) end
local function tabHint(tab) local own = modeWords(tab); return L(own and own[2] or tab.hint) end

local function lootModeAllowed(tab)
  if not tab.lootModes then return true end
  local mode = ns.loot and ns.loot.mode and ns.loot.mode()
  if not mode then return true end
  return tab.lootModes[mode] == true
end

-- Opens a page from the sidebar: a link tab runs its action.
local function activateTab(i)
  local tab = ui.tabs[i]
  if not tab then return end
  if tab.link then tab.link(); return end
  -- An officer window that lies over this one (no room beside it) steps aside when a page is chosen.
  if ns.util.closeCovering then ns.util.closeCovering() end
  selectTab(i)
end

local function tabListed(tab, officer)
  return tabAllowedFor(tab, officer) and (not tab.module or moduleOn(tab.module)) and lootModeAllowed(tab)
    and (not tab.available or tab.available())
end

local function groupList(group, officer)
  local list = {}
  for i, tab in ipairs(ui.tabs) do
    if tab.group == group and tabListed(tab, officer) then table.insert(list, i) end
  end
  return list
end

local function layoutTabs(officer)
  local y = -62
  local firstVisible
  ui.groupButtons = ui.groupButtons or {}
  for _, button in pairs(ui.groupButtons) do button:Hide() end
  for _, tab in ipairs(ui.tabs) do
    tab.visible = false
    tab.button:Hide()
    tab.page:Hide()
  end
  do
    local current = ui.tabs[ui.currentTab or 0]
    local currentGroup = current and current.group
    local rowPlan, rowIndex
    ui.sectionLayout = {}
    ui.sectionLines = 0
    for _, group in ipairs(GROUPS) do
      local list = groupList(group, officer)
      if #list > 0 then
        local button = ui.groupButtons[group]
        if not button then
          button = skinNav(newButton(panel, L(group), 140, nil, 24), "side", NAV_ICONS[group])
          ui.groupButtons[group] = button
        end
        -- The click picks from the list as it is now, not as it was when the button was made.
        button:SetScript("OnClick", function()
          local fresh = groupList(group, ns.isOfficer())
          local remembered = ui.lastInGroup and ui.lastInGroup[group]
          local pick = fresh[1]
          for _, i in ipairs(fresh) do if i == remembered then pick = i end end
          if pick then activateTab(pick) end
        end)
        y = y - (GROUP_GAP_BEFORE[group] or 0)
        at(button, panel, 16, y)
        button:Show()
        if group == currentGroup then button:LockHighlight() else button:UnlockHighlight() end
        y = y - 27
        for _, i in ipairs(list) do
          local tab = ui.tabs[i]
          if not tab.link then
            tab.visible = true
            firstVisible = firstVisible or i
          end
          if group == currentGroup and SECTION_ROW[group] and #list > 1 then
            if not rowPlan then
              local texts, real = {}, {}
              for _, j in ipairs(list) do
                local words = tabLabel(ui.tabs[j])
                ui.tabs[j].button:SetText(words)
                texts[#texts + 1] = words
                local text = ui.tabs[j].button.GetFontString and ui.tabs[j].button:GetFontString()
                local wide = text and text.GetStringWidth and text:GetStringWidth()
                real[words] = type(wide) == "number" and math.ceil(wide) + 8 or 0
              end
              -- Never narrower than the words themselves.
              local function sectionWidth(text) return math.max(real[text] or 0, ns.layoutMath.sectionWidth(text)) end
              local function compactSectionWidth(text) return math.max(real[text] or 0, ns.layoutMath.compactSectionWidth(text)) end
              local lastLine
              rowPlan, lastLine = planSectionRow(texts, sectionWidth)
              if lastLine >= 1 then -- zero-based: 1 is a row on two lines; buttons cut to their measured text may still fit on one
                local measured = {}
                for k, j in ipairs(list) do
                  local text = ui.tabs[j].button.GetFontString and ui.tabs[j].button:GetFontString()
                  local wide = text and text.GetStringWidth and text:GetStringWidth()
                  if type(wide) == "number" and wide > 0 then measured[texts[k]] = math.ceil(wide) + 20 end
                end
                rowPlan, lastLine = planSectionRow(texts, function(text) return measured[text] or sectionWidth(text) end)
              end
              if lastLine >= 1 then
                rowPlan = balanceSectionRow(texts, sectionWidth) or balanceSectionRow(texts, compactSectionWidth) or planSectionRow(texts, compactSectionWidth)
              end
              rowIndex = 0
            end
            rowIndex = rowIndex + 1
            local slot = rowPlan[rowIndex]
            tab.button:SetWidth(slot.width)
            at(tab.button, panel, CONTENT_X + slot.x, -(SECTION_Y + SECTION_LINE * slot.line))
            ui.sectionLayout[#ui.sectionLayout + 1] = { name = tab.name, x = slot.x, line = slot.line, width = slot.width }
            ui.sectionLines = math.max(ui.sectionLines or 0, slot.line + 1)
            tab.button:Show()
          elseif group == currentGroup and #list > 1 then
            at(tab.button, panel, 26, y)
            tab.button:Show()
            y = y - 24
          end
        end
        y = y - 6
      end
    end
  end
  local current = ui.tabs[ui.currentTab or 0]
  if not current or not current.visible then selectTab(firstVisible) else current.page:Show() end
  if ui.placePageTop then ui.placePageTop() end
end

local function moduleSignature()
  local parts = {}
  for _, module in ipairs(ns.MODULES or {}) do table.insert(parts, moduleOn(module.key) and "1" or "0") end
  table.insert(parts, ns.graveyard and ns.graveyard.visible() and "h" or "") -- the Hardcore page comes and goes with the character
  return table.concat(parts)
end

-- Tools tab rows: "Recipes - on", your switch, and the guild switch.
local function refreshModuleRows()
  local s = ns.getSettings and ns.getSettings() or {}
  for _, row in ipairs(ui.moduleRows or {}) do
    local guildOff = s.guildModules and s.guildModules.off and s.guildModules.off[row.key]
    local mineOff = s.modules and s.modules[row.key] == false
    local state
    if guildOff then state = L("off for the whole guild")
    elseif mineOff then state = L("off (your choice)")
    elseif not moduleOn(row.key) then state = L("on after /reload")
    else state = L("on") end
    row.label:SetText(L(ns.moduleName(row.key)) .. " - " .. state)
    row.mine:SetText(mineOff and L("Turn on") or L("Turn off"))
    row.guild:SetText(L(guildOff and "Guild: on" or "Guild: off"))
    -- Dynamic labels need the same measured padding as buttons built with text.
    -- Anchor the switches from the right so translations stay inside the page.
    local label = row.guild.GetFontString and row.guild:GetFontString()
    local needed = label and label.GetStringWidth and label:GetStringWidth()
    local guildWidth = math.max(110, type(needed) == "number" and needed + BUTTON_PADDING or 110)
    label = row.mine.GetFontString and row.mine:GetFontString()
    needed = label and label.GetStringWidth and label:GetStringWidth()
    local mineWidth = math.max(86, type(needed) == "number" and needed + BUTTON_PADDING or 86)
    local guildX = PAGE_WIDTH - 24 - guildWidth
    local mineX = guildX - mineWidth - 6
    row.guild:SetWidth(guildWidth); row.guild:SetPoint("TOPLEFT", row.parent, "TOPLEFT", guildX, row.y)
    row.mine:SetWidth(mineWidth); row.mine:SetPoint("TOPLEFT", row.parent, "TOPLEFT", mineX, row.y)
    row.label:SetWidth(math.max(80, mineX - 4))
  end
end

-- Home page text: plain-language state, and the Discord-sync line.
-- (9.3.4) "Send to Discord" / "Unsent changes" only where the data really goes to Discord: an officer whose character is linked
-- through a companion. Everyone else (members, in-game-only guilds, an officer with no companion yet) only saves the addon file.
local function sendsToDiscord()
  if ns.isInGameOnly and ns.isInGameOnly() then return false end
  if not (ns.isOfficer and ns.isOfficer()) then return false end
  local state = ns.verifyStatus and ns.verifyStatus() or {}
  return state.linked and true or false
end
ns.sendsToDiscord = sendsToDiscord
local function refreshHome(db, officer, me)
  if not ui.homeGreeting then return end
  local localOnly = ns.isInGameOnly and ns.isInGameOnly()
  if ui.sidebarSave then ui.sidebarSave:SetText(L(sendsToDiscord() and "Send to Discord" or "Save my addon data")) end
  -- The guild rank name as the game shows it ("Guild Master", custom ranks), else Officer/Member.
  local rankName
  if GetGuildInfo then local _; _, rankName = GetGuildInfo("player") end
  if type(rankName) ~= "string" or rankName == "" then rankName = officer and L("Officer") or L("Member") end
  ui.homeGreeting:SetText(string.format("%s   |cff999999%s|r", ns.displayName(me), rankName))

  do
    local signups
    for _, t in ipairs(ui.tabs or {}) do if t.name == "Signups" then signups = tabListed(t, officer) end end
    ui.homeRaidsPage = (officer or not signups) and "Calendar" or "Signups"
    ui.homeLinks.Calendar:SetText(L(ui.homeRaidsPage == "Signups" and "Raid sign-up" or "Calendar"))
    if officer or signups then ui.homeLinks.Calendar:Show() else ui.homeLinks.Calendar:Hide() end
    ui.homeSetup = ns.leaderSetup and ns.leaderSetup.asks() and "leader"
      or ns.firstRunSetup and not ns.firstRunSetup.completed() and not (ns.verifyStatus and ns.verifyStatus().linked) and "member" or nil
    ui.homeLinks.Setup:SetText(L(ui.homeSetup == "leader" and "Set up my guild" or "Finish setup"))
    if ui.homeSetup then ui.homeLinks.Setup:Show() else ui.homeLinks.Setup:Hide() end
  end

  local now = {}
  local raid = ns.getActiveRaid and ns.getActiveRaid()
  table.insert(now, raid and string.format(L("Raid running: %s (%d seen in your group)"), raid.title, ns.getPresenceCount and ns.getPresenceCount() or 0)
    or L("No raid is running."))
  local run = db.dungeon and db.dungeon.current
  if run then table.insert(now, string.format(L("Dungeon run: %s (%s)"), run.name or "?", string.lower(run.state or "?"))) end
  local bidText = moduleOn("bidding") and ns.bidding and ns.bidding.statusText and ns.bidding.statusText() or ""
  if bidText ~= "" then table.insert(now, bidText) end
  if ns.loot and ns.loot.describe and ns.getLootRules and ns.getLootRules() then table.insert(now, ns.loot.describe()) end
  local councilText = moduleOn("council") and ns.council and ns.council.current and ns.council.statusText() or ""
  if councilText ~= "" then table.insert(now, councilText) end
  -- How fresh the shared data is, in the player's own time.
  -- (Not "x and f()": that keeps only the first of the two values.)
  local source, madeAt
  if ns.standingsFreshness then source, madeAt = ns.standingsFreshness() end
  if source then
    table.insert(now, string.format(L("Standings: %s, %s."), source, ns.util.whenText(madeAt) or madeAt))
  elseif not localOnly then
    table.insert(now, L("Standings: none received yet (they arrive with the next sync)."))
  end
  -- Officers' ledgers that still differ (in-game-only guilds with ledger sync on).
  local waiting = officer and ns.ledgerSync and ns.ledgerSync.active and ns.ledgerSync.active() and ns.ledgerSync.waiting() or {}
  if #waiting > 0 then
    table.insert(now, string.format(L("Ledger sync: entries from %s are not merged yet; they merge while you are both online."), table.concat(waiting, ", ")))
  end
  local board = db.dungeonBoard
  if board and board.updatedAt then
    table.insert(now, string.format(L("Dungeon standings: %s%s."), ns.util.whenText(board.updatedAt) or board.updatedAt,
      board.from and string.format(L(", shared by %s"), board.from) or ""))
  end
  local carryLine = ns.carry and ns.carry.windowLine and ns.carry.windowLine() or ""
  if carryLine ~= "" then table.insert(now, carryLine) end
  ui.homeNow:SetText(table.concat(now, "\n"))

  local snapshot = db.readiness and db.readiness[me]
  if snapshot then
    local problems = 0
    for _, finding in ipairs(snapshot.findings or {}) do if finding.severity ~= "INFO" then problems = problems + 1 end end
    ui.homeGear:SetText(problems == 0 and string.format(L("%s: nothing missing."), statusWord(snapshot.status))
      or string.format(L("%s: %d thing(s) to fix (see My character)."), statusWord(snapshot.status), problems))
  else
    ui.homeGear:SetText(L("No gear check yet. Open My character."))
  end

  -- Linking block: shown for guilds that use Discord, with what the addon knows of the state.
  if ui.linkStatus then
    local inGuild = not IsInGuild or IsInGuild()
    local show = not localOnly and inGuild
    local state = show and ns.verifyStatus and ns.verifyStatus() or {}
    -- 9.5.4: once the character is linked, the download links and the how-to go away; only the status line stays.
    local help = show and not state.linked
    ui.homeLinked = show and state.linked == true
    ui.homeHelp = help -- an in-game-only guild has neither block: the page ends at the buttons
    for _, widget in ipairs(ui.linkWidgets or {}) do if help then widget:Show() else widget:Hide() end end
    if show then ui.linkStatus:Show() else ui.linkStatus:Hide() end
    if show then
      ui.linkStatus:SetText(state.linked and ("|cff55dd55" .. L("Linked to Discord.") .. "|r")
        or state.pending and ("|cffffcc33" .. L("Waiting for the next sync to confirm your link.") .. "|r")
        or ("|cffff7755" .. L("Not linked to Discord yet.") .. "|r"))
    end
  end

  ui.syncStatus = ns.syncNow and ns.syncNow.statusLine and ns.syncNow.statusLine() or ""
  do
    local saved = ns.syncNow and ns.syncNow.lastSavedLine and ns.syncNow.lastSavedLine()
    if saved then ui.syncStatus = ui.syncStatus .. " " .. saved end
  end
  if ui.sidebarSync then
    local dirty = ns.syncNow and ns.syncNow.isDirty and ns.syncNow.isDirty()
    -- (5 Dec 2026) Plain words and the last save as a time of day (SyncNow.lua's footerText), not "Unsent changes - 11 h ago".
    if ns.syncNow and ns.syncNow.footerText then
      ui.sidebarSync:SetText(ns.syncNow.footerText(dirty, sendsToDiscord(), ns.syncNow.savedAt and ns.syncNow.savedAt()))
    else
      ui.sidebarSync:SetText(dirty and L("Local changes") or L("All saved"))
    end
  end
end

refresh = function()
  if ui.localGuildInfo then ui.localGuildInfo:SetText(ns.localGuild and ns.localGuild.describe() or "") end
  if ui.localGuildSync then pcall(ui.localGuildSync) end
  if not panel or not panel:IsShown() then return end
  local db = ns.getDb and ns.getDb()
  if not db then return end
  local officer = ns.isOfficer()
  local modules = moduleSignature()
  -- The core was changed: the loot page may be another one, or the same one under another name.
  local lootMode = ns.loot and ns.loot.mode and ns.loot.mode() or nil
  if ui.lastLootMode ~= lootMode then ui.lastLootMode, ui.lastOfficer = lootMode, nil end
  local leader = ns.ready ~= nil and ns.ready.canView() or false
  local activeGroup = ui.tabs[ui.currentTab or 0] and ui.tabs[ui.currentTab].group
  if ui.lastOfficer ~= officer or ui.lastLeader ~= leader or ui.lastModules ~= modules or ui.lastGroup ~= activeGroup then
    ui.lastGroup = activeGroup
    ui.lastOfficer = officer
    ui.lastLeader = leader
    ui.lastModules = modules
    for _, widget in ipairs(ui.officerOnly) do
      if officer then widget:Show() else widget:Hide() end
    end
    for _, entry in ipairs(ui.moduleWidgets or {}) do
      if moduleOn(entry.key) and (officer or not entry.officer) then entry.widget:Show() else entry.widget:Hide() end
    end
    layoutTabs(officer)
  end
  refreshModuleRows()

  local me = ns.playerName()
  local name = selectedPlayer()
  refreshHome(db, officer, me)
  if ui.refreshPugs then ui.refreshPugs() end
  if ui.calendarStatus then
    ui.calendarStatus:SetText(moduleOn("calendar") and ns.calendar and ns.calendar.statusText and ns.calendar.statusText() or "")
  end
  if ui.reserveStatus then
    ui.reserveStatus:SetText(moduleOn("reserve") and ns.reserve and ns.reserve.statusText and ns.reserve.statusText(14) or "")
  end
  if ns.raidLoot then ns.raidLoot.draw() end
  if ui.reserveRows then
    ui.reserveRows.draw()
    local open = moduleOn("council") and ns.council and ns.council.current ~= nil
    if open then ui.reserveRows.frame:Show(); ui.reserveStatus:Hide() else ui.reserveRows.frame:Hide(); ui.reserveStatus:Show() end
  end

  if officer then
    local here = ui.tabs[ui.currentTab or 0]
    if ns.raidCheck and ns.raidCheck.refresh and here and here.name == "Raid" then ns.raidCheck.refresh() end
    if ns.fairBench and here and here.name == "Raid" then ns.fairBench.refresh() end
    local raid = ns.getActiveRaid and ns.getActiveRaid()
    for _, b in ipairs(ui.attendButtons or {}) do
      if raid then b:Enable() else b:Disable() end
    end
    ui.raidInfo:SetText(raid and string.format(L("Active raid: |cffffffff%s|r (started %s, %d seen in group)"), raid.title,
      raid.startedAt, ns.getPresenceCount and ns.getPresenceCount() or 0) or L("No active raid."))

    local discord = name and ns.getStanding and ns.getStanding(name)
    if not name then
      ui.epgpInfo:SetText(L("Pick a player at the top (target them, or Me / Group...)."))
    else
      -- Discord = the bot's official totals; "this PC" = entries recorded
      -- here that may not have been imported yet.
      local lines = { ns.displayName(name) }
      local source = ns.standingsSource and ns.standingsSource() or L("Connected snapshot")
      -- An award goes to the running core's own pool when it has one, so these lines read that pool.
      local core = ns.loot and ns.loot.core and ns.loot.core()
      local pool = core and core.pool and core.id or nil
      if pool then
        local row = ns.effectiveStanding(name, pool)
        table.insert(lines, string.format("%s: EP %d   GP %d   PR %.2f", core.name or pool, row.ep, row.gp, row.pr))
      elseif ns.isInGameOnly and ns.isInGameOnly() then
        local row = ns.effectiveStanding(name)
        table.insert(lines, string.format("%s: EP %d   GP %d   PR %.2f", source, row.ep, row.gp, row.pr))
      else
        table.insert(lines, discord and string.format("%s: EP %d   GP %d   PR %.2f", source, discord.ep, discord.gp, discord.pr) or L("No standings yet."))
      end
      local ep, gp = ns.recordedHere(name, pool)
      if ep then table.insert(lines, string.format(L("Recorded on this PC:  EP %d   GP %d"), ep, gp)) end
      ui.epgpInfo:SetText(table.concat(lines, "\n"))
    end

    if ui.councilRows then
      if ui.councilWords then ui.councilWords() end
      ui.councilRows.draw()
      local session = moduleOn("council") and ns.council and ns.council.current
      if session and session.open and not ui.councilTickPending and C_Timer then
        ui.councilTickPending = true
        C_Timer.After(1, function() ui.councilTickPending = false; refresh() end)
      end
    end
    ui.lootRows.draw()
    if ns.loot and ns.loot.drops then
      local drops = ns.loot.drops()
      for _, list in ipairs(ui.dropLists or {}) do
        for i, row in ipairs(list.rows) do
          local entry = drops[i]
          row.index = entry and i or nil
          if entry then
            row.button:Show()
            row.label:SetText(entry.link .. (entry.holder and ("  |cff999999" .. entry.holder .. "|r") or ""))
          else
            row.button:Hide()
            row.label:SetText("")
          end
        end
        list.empty:SetText(#drops == 0 and L("Nothing yet: epic items that drop while you are in a raid show here.") or "")
      end
    end
    countTrades()
    -- Keep the bid countdown moving while bidding is open.
    local auction = moduleOn("bidding") and ns.bidding and ns.bidding.current
    if auction and auction.open and not ui.bidTickPending and C_Timer then
      ui.bidTickPending = true
      C_Timer.After(1, function() ui.bidTickPending = false; refresh() end)
    end
  end

  local snapshot = db.readiness[me]
  if snapshot then
    -- (9.1.3) The findings are stored (and sent to officers) in English; the window says them in the player's language.
    local function findingText(finding)
      local text = finding.message or ""
      local list = string.match(text, "^Empty slots %(normal while levelling%): (.-)%.$")
      if list then return string.format(L("Empty slots (normal while levelling): %s."), list) end
      list = string.match(text, "^Missing enchants: (.-)%.$")
      if list then return string.format(L("Missing enchants: %s."), list) end
      return L(text)
    end
    local problems = {}
    -- Empty slots go on one line ("Nothing equipped: Head, Legs."), not one line each.
    local emptySlots = {}
    for _, finding in ipairs(snapshot.findings or {}) do
      local slot = string.match(finding.message or "", "^Missing (%a+) equipment%.$")
      if slot then table.insert(emptySlots, L(slot == "MainHand" and "Main hand" or slot))
      elseif finding.severity ~= "INFO" then table.insert(problems, findingText(finding)) end
    end
    if #emptySlots > 0 then table.insert(problems, 1, string.format(L("Nothing equipped: %s."), table.concat(emptySlots, ", "))) end
    -- Notes that are not problems (empty slots while levelling) are shown greyed below.
    local notes = {}
    for _, finding in ipairs(snapshot.findings or {}) do
      if finding.code == "EMPTY_SLOTS_LOW_LEVEL" then table.insert(notes, "|cff999999" .. findingText(finding) .. "|r") end
    end
    ui.gearInfo:SetText(string.format(L("Last check: %s%s\n%s"), statusWord(snapshot.status),
      snapshot.itemLevel and string.format(L("   Item level %s"), snapshot.itemLevel) or "",
      (#problems > 0 and table.concat(problems, "\n") or L("Nothing missing."))
        .. (#notes > 0 and ("\n" .. table.concat(notes, "\n")) or "")))
  else
    ui.gearInfo:SetText(L("No gear check yet."))
  end

  local attuneTarget = (officer and name) or me
  local done = {}
  for key, entry in pairs(db.attunements[attuneTarget] or {}) do
    if entry.completed then table.insert(done, key) end
  end
  table.sort(done)
  local doneText = #done > 0 and table.concat(done, ", ") or L("none recorded")
  ui.attuneInfo:SetText((attuneTarget == me and string.format(L("You have done: %s"), doneText)
    or string.format(L("%s has done: %s"), attuneTarget, doneText)) ..
    (officer and L("\n(Officers: Mark done applies to the selected player.)") or ""))

  refreshReady()
  if ui.craftMine and ui.craftCooldowns and ns.recipes then
    ui.craftMine:SetText(ns.recipes.mineText and ns.recipes.mineText() or "")
    local lines = ns.recipes.cooldownLines and ns.recipes.cooldownLines(false) or {}
    local shown = {}
    for i = 1, math.min(8, #lines) do shown[i] = lines[i] end
    ui.craftCooldowns:SetText(#shown > 0 and table.concat(shown, "\n")
      or ("|cff999999" .. L("No profession cooldowns are known. They are read when you open a profession window.") .. "|r"))
  end

  local updatedAt = ns.getStandingsUpdatedAt and ns.getStandingsUpdatedAt()
  local core = standingsCore()
  ui.standingsView:SetText(core and (L("Core") .. ": " .. core.name) or L("Guild-wide standings"))
  ui.standingsScope:SetText(core and (core.pool and L("Core roster - separate point pool") or L("Core roster - shared guild point pool")) or L(ns.isInGameOnly and ns.isInGameOnly() and "Known local and shared characters" or "All linked guild characters"))
  local localOnly = ns.isInGameOnly and ns.isInGameOnly()
  if not updatedAt and not localOnly then
    ui.standingsPlayer:SetText(L("No standings yet."))
    ui.standingsList:SetText(L(ns.isInGameOnly and ns.isInGameOnly() and "No shared standings yet. Officers can publish their local ledger on the Standings page." or "They come from the Discord bot through an officer's addon. Check back after the next raid."))
    ns.standingsTable.set({}, name, core and core.id or "")
  else
    local rows = standingsRows(core)
    local row
    for _, entry in ipairs(rows) do if entry.name == name then row = entry.row; break end end
    ui.standingsPlayer:SetText(core and not row and string.format(L("%s is not in this core's roster."), ns.displayName(name or "?"))
      or row and string.format("%s:  EP %d   GP %d   PR %.2f", ns.displayName(name), row.ep, row.gp, row.pr)
      or (ns.standingProblemText and ns.standingProblemText(name))
      or string.format(L("%s: no standings (character not linked on Discord?)"), ns.displayName(name or "?")))
    local lines = { ns.standingsSource and ns.standingsSource() or L("Local ledger (this PC)") }
    if updatedAt then lines[#lines + 1] = string.format(L("Top by PR (snapshot, %s):"), ns.util.whenText(updatedAt) or updatedAt) end
    if #rows == 0 and (core or not localOnly) then table.insert(lines, L("No characters in this view.")) end
    -- 9.5.4: when nobody has any EP or GP yet, one line instead of an alphabetical list of zeros.
    local anyPoints = false
    for _, r in ipairs(rows) do
      if (tonumber(r.row.ep) or 0) ~= 0 or (tonumber(r.row.gp) or 0) ~= 0 or (tonumber(r.row.pr) or 0) ~= 0 then anyPoints = true; break end
    end
    if #rows > 0 and not anyPoints then table.insert(lines, L("No EP/GP recorded yet.")) end
    ui.standingsList:SetText(table.concat(lines, "\n"))
    ns.standingsTable.set(anyPoints and rows or {}, name, core and core.id or "")
  end
  if ui.gearColumns and ns.ready and ns.ready.gearColumns then
    local cols, count = ns.ready.gearColumns()
    ui.gearFull = cols.fullByRow
    ui.gearRowCount = count
    for key, column in pairs(ui.gearColumns) do
      local lines = {}
      local room = ui.gearRoom and ui.gearRoom[key]
      for i, line in ipairs(cols[key]) do
        local limit = GEAR_LIMIT[key] or 40
        lines[i] = gearClip(line, limit)
        -- By the real width too: a wide name that wrapped to a second line put every name under it beside another member's gear.
        while room and ui.gearMeasure and limit > 6 do
          ui.gearMeasure:SetText(lines[i])
          local wide = ui.gearMeasure:GetStringWidth()
          if type(wide) ~= "number" or wide <= room - 2 then break end
          limit = math.min(limit, #lines[i]) - 1
          lines[i] = gearClip(line, limit)
        end
      end
      column:SetText(table.concat(lines, "\n"))
    end
    -- Nothing shared yet: the explanation instead of an empty table.
    ui.gearEmpty:SetText(count == 0 and ns.ready.gearText() or "")
    for _, head in pairs(ui.gearHeaders) do if count == 0 then head:Hide() else head:Show() end end
  end
  if updateGuildScroll then updateGuildScroll() end
end

local function raiseWindow(frame, level, seen)
  seen = seen or {}
  if seen[frame] then return end
  seen[frame] = true
  frame:SetFrameStrata("DIALOG")
  frame:SetFrameLevel(level)
  for _, child in ipairs({ frame:GetChildren() }) do
    if type(child) == "table" or type(child) == "userdata" then raiseWindow(child, level + 1, seen) end
  end
end

-- Short pages should not scroll. Text-heavy standings/crafting can grow, but
-- never reserve an entire standalone-window height inside a shorter host.
updateGuildScroll = function()
  local tab = ui.tabs[ui.currentTab or 0]
  if not ui.guildScroll or not tab or not SCROLLED_PAGES[tab.name] then return end
  local function textHeight(label)
    local height = label and label.GetStringHeight and label:GetStringHeight()
    return type(height) == "number" and height or 16
  end
  local height = 220
  if tab.name == "Standings" then height = 80 + textHeight(ui.standingsList) + 8 + (ns.standingsTable.height or 0) + 48
  elseif tab.name == "Local guild" then height = (ui.localGuildInfoTop or 220) + textHeight(ui.localGuildInfo) + 12
  elseif tab.name == "Crafting" then
    height = ui.craftHeight and ui.craftHeight() or 400
  elseif tab.name == "Home" then
    -- Greeting and "Right now" (54), the gear check, then the Discord block ending with the companion steps
    -- (the last label hangs 312 below the gear text): the whole page scrolls instead of being cut at the bottom.
    height = 54 + textHeight(ui.homeNow) + 16 + 16 + 6 + textHeight(ui.homeGear) + (ui.homeLinked and 140 or 274) + (ui.homeSteps and not ui.homeLinked and textHeight(ui.homeSteps) or 0) + 12
  -- The raid controls end near y=-256; the raid night check below them grows with what is missing.
  elseif tab.name == "Raid" then height = (ns.fairBench and ns.fairBench.bottom() or ns.raidCheck and ns.raidCheck.bottom and ns.raidCheck.bottom() or 262) + 8
  elseif tab.name == "Layer invite" then height = 330 -- the last of five request rows ends near y=-316
  elseif tab.name == "EPGP" then height = 252 -- the lowest widget ends near y=-218, a 22 px button
  elseif tab.name == "Roster admin" then height = 36 + 30 + 40
  elseif tab.name == "Officer tools" then height = ui.versionsOpen and 34 + ns.addonCheck.HEIGHT or 12 + math.ceil((#OFFICER_TOOLS + (ns.addonCheck and 1 or 0)) / 2) * 38 + 12
  elseif tab.name == "Gear" then height = 54 + math.max(textHeight(ui.gearList), textHeight(ui.gearEmpty)) + 12
  elseif tab.name == "Calendar" then height = 70 + textHeight(ui.calendarStatus) + 12 end
  -- An in-game-only guild has no link block and no companion steps on Home: the page ends at the buttons.
  if tab.name == "Home" and not ui.homeLinked and not ui.homeHelp then height = height - 174 end
  local scroll = ui.guildScroll
  local viewport = math.max(1, scroll:GetHeight())
  local range = scrollRange(height, viewport)
  -- Extra room under the page: the game clamps scrolling to the child height, ours to `range`, so
  -- the game can never be the one stopping short of the last row.
  local pageHeight = math.max(viewport, height + SCROLL_PADDING + SCROLL_SLACK)
  -- The Crafting page knows its exact height, and the Request form is sized to the window: when it fits, the page is
  -- exactly the window's height, so the game measures no range and the wheel cannot push it up into empty space
  -- (the scrollbar showed and the form scrolled away, in-game test, 12 Dec 2026).
  if tab.name == "Crafting" and range <= 1 then pageHeight = viewport end
  local currentHeight = tab.page.GetHeight and tab.page:GetHeight()
  if type(currentHeight) ~= "number" or math.abs(currentHeight - pageHeight) > 0.5 then tab.page:SetHeight(pageHeight) end
  -- A narrower host (the game's calendar) shows less than PAGE_WIDTH: size the page to what
  -- is visible so text anchored to its right edge wraps instead of being cut off.
  local visible = scroll:GetWidth()
  if type(visible) == "number" and visible > 100 then
    local width = math.min(PAGE_WIDTH, visible)
    tab.page:SetWidth(width)
    for _, label in ipairs({ ui.calendarIntro, ui.calendarStatus }) do label:SetWidth(width - 8) end
  end
  ui.guildScrollRange = range
  -- Tell the scrollbar the true range now: it only re-measures on a later frame and until then
  -- clamped the thumb (and the page) short of the last rows.
  local bar = type(scroll.ScrollBar) == "table" and scroll.ScrollBar or nil
  if bar and bar.SetMinMaxValues then pcall(bar.SetMinMaxValues, bar, 0, range) end
  -- Clamp to the larger of our estimate and the game's measured range (the estimate is often
  -- smaller and used to pull the page back up).
  local limit = range
  local measured = scroll.GetVerticalScrollRange and scroll:GetVerticalScrollRange()
  if type(measured) == "number" and measured > limit then limit = measured end
  local offset = scroll:GetVerticalScroll()
  if type(offset) == "number" and offset > limit then
    scroll:SetVerticalScroll(limit)
    wantedScroll[scroll] = limit
  end
  if bar then
    if range > 1 then bar:Show() else bar:Hide() end
  end
end
ui.standingsResized = function() updateGuildScroll() end -- the standings table changed page

ui.relayoutCrafting = function() if updateGuildScroll then updateGuildScroll() end end

-- Where the page starts. A page that acts on a player has the Player field above it; when the section row is shown (up to two
-- lines high) the field moves down below that row and the page below the field, so the two never overlap.
-- Returns where the page starts, how far the Player field moves down, and where the gold rule goes: always under the title or
-- the section row, never across a button.
local PAGE_TOP = 66 + TOP_PAD
local RULE_HALF = 8 -- the rule's art is 16 tall with its line in the middle
function ui.pageTopFor(tab)
  local lines = ui.sectionLines or 0
  local player = tab and tab.usesPlayer
  if lines == 0 and not player then
    -- One page of its own (Crafting, Layer, Settings): the title, the rule right under it, then the page.
    return PAGE_TOP - 14, 0, 37 + TOP_PAD
  end
  local rowBottom = SECTION_Y + 22 + SECTION_LINE * (math.max(1, lines) - 1)
  if lines <= 1 and not player then return PAGE_TOP, 0, 51 + TOP_PAD end
  local rule = rowBottom + 6 - RULE_HALF
  if not player then return rowBottom + 16, 0, rule end
  local shift = rowBottom + 14 - 28 - TOP_PAD -- the Player field sits at 28 when there is no row
  return PAGE_TOP + shift - 2, shift, rule
end
function ui.placePageTop()
  local tab = ui.tabs[ui.currentTab or 0]
  if not tab or not panel then return end
  local top, shift, rule = ui.pageTopFor(tab)
  ui.pageTop = top
  -- The menu on the left and the page tabs on top: an officer window that has to lie over this one leaves them free (Util.lua).
  panel.guildedMenu = { x = CONTENT_X - 10, y = SECTION_Y + 22 + SECTION_LINE * (math.max(1, ui.sectionLines or 0) - 1) + 8 }
  if ui.headerRule and ui.headerRule.SetPoint then
    ui.headerRule:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X - 6, -rule)
    ui.headerRule:SetPoint("TOPRIGHT", panel, "TOPRIGHT", -16, -rule)
  end
  if tab.page and type(tab.page.placePane) == "function" then tab.page.placePane() end
  -- A short title under a one-line section row, in the gap above the page: where you are, and what it is for. Two-line rows
  -- and pages with the Player field have no room and keep the tooltip.
  if ui.pageHint then
    if (ui.sectionLines or 0) == 1 and not tab.usesPlayer then
      ui.pageHint:SetText(tabLabel(tab) .. (tab.hint and ("   |cff999999" .. tabHint(tab) .. "|r") or ""))
      ui.pageHint:Show()
    else
      ui.pageHint:SetText(""); ui.pageHint:Hide()
    end
  end
  local rowEnd
  for _, widget in ipairs(ui.playerRow or {}) do
    if widget.baseX then
      if rawget(widget, "guildedWidth") then fitButton(widget) end
      local x = math.max(widget.baseX, rowEnd and rowEnd + ROW_GAP or 0)
      at(widget, panel, x, widget.baseY - shift)
      local isLabel = widget.GetObjectType and widget:GetObjectType() == "FontString"
      local wide = isLabel and widget.GetStringWidth and widget:GetStringWidth() or not isLabel and widget.GetWidth and widget:GetWidth()
      rowEnd = type(wide) == "number" and math.ceil(x + wide) or nil
    end
  end
  if ui.guildScroll then
    ui.guildScroll:ClearAllPoints()
    ui.guildScroll:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X, -top)
    ui.guildScroll:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -28 - RIGHT_PAD, 44)
  end
  if not SCROLLED_PAGES[tab.name] then
    tab.page:ClearAllPoints()
    tab.page:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X, -top)
    tab.page:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -22 - RIGHT_PAD, 44)
  end
end

selectTab = function(index)
  if not index or not ui.tabs[index] then return end
  if ui.guildScroll and not SCROLLED_PAGES[ui.tabs[index].name] then
    ui.guildScroll:Hide()
  elseif ui.guildScroll then
    local page = ui.tabs[index].page
    ui.guildScroll:Show()
    page:SetParent(ui.guildScroll)
    page:ClearAllPoints()
    page:SetSize(PAGE_WIDTH, PANEL_HEIGHT - 110)
    ui.guildScroll:SetScrollChild(page)
    page:SetPoint("TOPLEFT", ui.guildScroll, "TOPLEFT", 0, 0)
    ui.guildScroll:SetVerticalScroll(0)
    ns.resetScrollWanted(ui.guildScroll)
    raiseWindow(page, ui.guildScroll:GetFrameLevel() + 1)
  end
  -- The status line answers what was just done on a page; another page starts without it.
  if ui.currentTab ~= index and ui.status then ui.status:SetText("") end
  ui.currentTab = index
  ui.lastInGroup = ui.lastInGroup or {}
  ui.lastInGroup[ui.tabs[index].group or ""] = index
  -- The unsent-changes block means nothing on pages that only read. The save button is a secure frame that lives outside the
  -- window (see ui.updateSendButton), so it follows after combat if this happens in combat.
  do
    local readOnly = READ_ONLY_PAGES[ui.tabs[index].name]
    if ui.sidebarSync then if readOnly then ui.sidebarSync:Hide() else ui.sidebarSync:Show() end end
    if ui.updateSendButton then ui.updateSendButton() end
  end
  for i, tab in ipairs(ui.tabs) do
    if i == index then tab.page:Show(); tab.button:LockHighlight() else tab.page:Hide(); tab.button:UnlockHighlight() end
  end
  if ui.pageTitle and SECTION_ROW[ui.tabs[index].group] and #groupList(ui.tabs[index].group, ns.isOfficer()) > 1 then
    ui.pageTitle:SetText("")
  elseif ui.pageTitle then
    ui.pageTitle:SetText(tabLabel(ui.tabs[index]) .. (ui.tabs[index].hint and ("   |cff999999" .. tabHint(ui.tabs[index]) .. "|r") or ""))
  end
  -- The Player field only matters on pages that act on a player.
  for _, widget in ipairs(ui.playerRow or {}) do
    if ui.tabs[index].usesPlayer then widget:Show() else widget:Hide() end
  end
  ui.currentTab = index
  ui.placePageTop()
  local s = settings()
  if s then s.panelTab = ui.tabs[index].name end
  if picker then picker:Hide() end
  refresh()
end

-- ---------------------------------------------------------------------
-- Window
-- ---------------------------------------------------------------------

local function buildPanel()
  panel = CreateFrame("Frame", "GuildedPanel", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
  panel:SetWidth(PANEL_WIDTH)
  panel:SetHeight(PANEL_HEIGHT)
  panel:SetFrameStrata("DIALOG")
  panel:SetPoint("CENTER")
  panel:SetMovable(true)
  panel:SetClampedToScreen(true)
  panel:EnableMouse(true)
  panel:RegisterForDrag("LeftButton")
  -- While the window is dragged, the save button (a secure frame outside the window, see ui.updateSendButton) is placed
  -- again on every frame, so it moves with the window instead of catching up a moment later.
  panel:SetScript("OnDragStart", function(self) if self:IsMovable() then self:StartMoving(); ui.sendDragging = true end end)
  panel:SetScript("OnDragStop", function(self)
    self:StopMovingOrSizing()
    ui.sendDragging = false
    if ui.updateSendButton then ui.updateSendButton() end
    -- Where you left it is where it opens next time.
    local s = settings()
    local point, _, relativePoint, x, y = self:GetPoint()
    if s and point then s.panelPoint = { point, relativePoint, math.floor(x or 0), math.floor(y or 0) } end
  end)
  do
    local s = settings()
    local saved = s and s.panelPoint
    if type(saved) == "table" and saved[1] then
      panel:ClearAllPoints()
      panel:SetPoint(saved[1], UIParent, saved[2] or saved[1], tonumber(saved[3]) or 0, tonumber(saved[4]) or 0)
    end
    if s and tonumber(s.panelScale) and panel.SetScale then panel:SetScale(tonumber(s.panelScale)) end
  end
  -- 9.6.10: Guilded's own frame (gold border with gem corners, painted navy background; Skin.lua). The game's dialog
  -- border stays as the fallback when the skin is missing.
  if ns.skin and ns.skin.frame then
    ns.skin.frame(panel, "window")
  elseif panel.SetBackdrop then
    panel:SetBackdrop({
      bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background",
      edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
      tile = true, tileSize = 32, edgeSize = 32,
      insets = { left = 11, right = 12, top = 12, bottom = 11 }
    })
  end
  -- The dialog background is see-through: a window under the tools window (the guild window)
  -- showed through it. A dark backing behind the free-floating window. Guilded's own frame has a solid painted background, so
  -- there the backing stays away: it covered the painting and left the page flat black (24 Dec 2026).
  ui.solidBack = panel:CreateTexture(nil, "BACKGROUND", nil, -7)
  ui.solidBack:SetPoint("TOPLEFT", panel, "TOPLEFT", 11, -12)
  ui.solidBack:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -12, 11)
  if ui.solidBack.SetColorTexture then ui.solidBack:SetColorTexture(0.04, 0.04, 0.05, 1) end
  local skinned = rawget(panel, "guildedFrameSkin") ~= nil
  if skinned then ui.solidBack:Hide() else ui.solidBack:Show() end

  -- Which page this is, and what it is for.
  ui.pageTitle = newLabel(panel, "", "GameFontNormal")
  ui.pageTitle:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X, -16 - TOP_PAD)
  ui.pageTitle:SetWidth(PAGE_WIDTH - 90); ui.pageTitle:SetJustifyH("LEFT") -- clear of the window's - + x buttons
  if ui.pageTitle.SetWordWrap then ui.pageTitle:SetWordWrap(false) end
  ui.pageHint = newLabel(panel, "", "GameFontNormalSmall")
  ui.pageHint:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X, -42 - TOP_PAD)
  ui.pageHint:SetWidth(PAGE_WIDTH)
  ui.pageHint:SetHeight(14)

  -- Sidebar background, title and rank line.
  local sidebar = skinned and ns.skin.sidebar(panel, "BACKGROUND") or panel:CreateTexture(nil, "BACKGROUND")
  sidebar:SetPoint("TOPLEFT", panel, "TOPLEFT", 14, -14)
  sidebar:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", 14, 14)
  sidebar:SetWidth(SIDEBAR_WIDTH)
  if not skinned and sidebar.SetColorTexture then sidebar:SetColorTexture(0, 0, 0, 0.45) end
  -- A thin gold edge between the sidebar and the page, and a gold rule under the page title (10 Dec 2026 polish).
  if skinned then
    -- 9.6.10: a fading gold rule between the sidebar and the page, the gem rule under the page title, a ribbon behind
    -- the window's name.
    local edge = ns.skin.dividerV(panel, "ARTWORK")
    edge:SetPoint("TOPLEFT", sidebar, "TOPRIGHT", -4, -6); edge:SetPoint("BOTTOMLEFT", sidebar, "BOTTOMRIGHT", -4, 6)
    local rule = ns.skin.divider(panel, "ARTWORK")
    rule:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X - 6, -51 - TOP_PAD); rule:SetPoint("TOPRIGHT", panel, "TOPRIGHT", -16, -51 - TOP_PAD)
    ui.headerRule = rule
    local plate = ns.skin.titlePlate(panel, "BORDER")
    plate:SetSize(SIDEBAR_WIDTH + 4, 46); plate:SetPoint("TOPLEFT", panel, "TOPLEFT", 12, -8)
  else
    local edge = panel:CreateTexture(nil, "ARTWORK")
    edge:SetPoint("TOPLEFT", sidebar, "TOPRIGHT", 0, 0); edge:SetPoint("BOTTOMLEFT", sidebar, "BOTTOMRIGHT", 0, 0); edge:SetWidth(1)
    if edge.SetColorTexture then edge:SetColorTexture(0.85, 0.65, 0.2, 0.35) end
    local rule = panel:CreateTexture(nil, "ARTWORK")
    rule:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X - 6, -51); rule:SetPoint("TOPRIGHT", panel, "TOPRIGHT", -16, -51); rule:SetHeight(1)
    -- A plain colour: the gradient call drew nothing on WoW Forever (seen in game, 10 Dec 2026).
    if rule.SetColorTexture then rule:SetColorTexture(0.85, 0.65, 0.2, 0.45) end
    ui.headerRule = rule
  end
  local logo = panel:CreateTexture(nil, "ARTWORK", nil, 3)
  -- 9.6.10 (owner, 12 December 2026: the ribbon header "doesn't look polished"): the crest cut out of its square, larger, and the
  -- name in the game's title face, gold with a shadow, on a soft glow with a fine gold rule (TitlePlate.tga).
  logo:SetSize(skinned and 40 or 26, skinned and 40 or 26); logo:SetPoint("TOPLEFT", panel, "TOPLEFT", skinned and 22 or 20, skinned and -10 or -16)
  logo:SetTexture(skinned and ns.skin.path("Crest") or ICON)
  local title = newLabel(panel, "Guilded", "GameFontNormalLarge")
  title:SetPoint("TOPLEFT", panel, "TOPLEFT", skinned and 66 or 52, skinned and -20 or -26)
  if skinned and title.SetFont then
    local ok, set = pcall(title.SetFont, title, "Fonts\\MORPHEUS.TTF", 22, "")
    if not ok or set == false then pcall(title.SetFont, title, "Fonts\\FRIZQT__.TTF", 18, "") end
    if title.SetTextColor then title:SetTextColor(1, 0.82, 0.38) end
    if title.SetShadowOffset then title:SetShadowOffset(1, -1) end
    if title.SetShadowColor then title:SetShadowColor(0, 0, 0, 1) end
  end
  local close = ns.skinned("closeButton", CreateFrame("Button", nil, panel, "UIPanelCloseButton"))
  close:SetPoint("TOPRIGHT", panel, "TOPRIGHT", skinned and -12 or -4, skinned and -12 or -4)
  -- 10.0.3 (owner, 16 December 2026: opened from the minimap in combat, the window "cannot close"): the template's own click
  -- goes through the game's HideUIPanel, which does nothing for an addon window during combat. Hide it directly, as Escape and
  -- the minimap button do; the window holds no secure frame, so Hide is allowed in combat.
  close:SetScript("OnClick", function() panel:Hide() end)
  ui.closeButton = close
  -- Window size where it can be found (it also lives in Settings).
  ui.sizeButtons = {
    tip(at(newButton(panel, "-", 24, function() run("menu scale smaller") end, 20), panel, PANEL_WIDTH - 98, -14), "Smaller window"),
    tip(at(newButton(panel, "+", 24, function() run("menu scale bigger") end, 20), panel, PANEL_WIDTH - 72, -14), "Bigger window"),
  }

  -- Sidebar footer: one button that gets your data to Discord, and whether anything is waiting.
  ui.sidebarSync = newLabel(panel, "", "GameFontHighlightSmall")
  ui.sidebarSync:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", 24, 70)
  -- Inside the sidebar: a long translation wraps upwards instead of running over the page.
  ui.sidebarSync:SetWidth(SIDEBAR_WIDTH - 24)
  -- The save button runs /reload for you, so it is a secure button. A secure frame makes the frames around it protected in
  -- combat (the window could not be shown, hidden or moved: "Guilded tried to call GuildedPanel:Show()", 13 Nov 2026, and the
  -- bursts of "UNKNOWN()" after roster updates). So it is not inside the window: its parent is UIParent and nothing is
  -- anchored to the window; it is placed over the sidebar from the window's rectangle, out of combat only.
  local sendButton = ns.syncNow and ns.syncNow.reloadButton(UIParent, L(sendsToDiscord() and "Send to Discord" or "Save my addon data"), 148, 26)
    or newButton(UIParent, L(sendsToDiscord() and "Send to Discord" or "Save my addon data"), 148, function() run("sync") end, 26)
  sendButton:SetFrameStrata("DIALOG")
  sendButton:SetFrameLevel((panel:GetFrameLevel() or 1) + 30)
  sendButton:Hide()
  ui.sidebarSave = sendButton
  ui.homeSave = sendButton -- one shared save action; retained internal alias
  -- The tooltip says first that the click reloads the interface, then where things stand.
  tip(sendButton, function()
    if ns.syncNow and ns.syncNow.buttonTip then return ns.syncNow.buttonTip(sendsToDiscord(), ui.syncStatus) end
    return ui.syncStatus
  end)

  -- Shared player field (shown only on pages that act on a player).
  ui.playerRow = {}
  local function playerWidget(widget, x, y) table.insert(ui.playerRow, widget); widget.baseX, widget.baseY = x, y; return widget end
  playerWidget(at(newLabel(panel, L("Player")), panel, CONTENT_X, -32 - TOP_PAD), CONTENT_X, -32 - TOP_PAD)
  ui.playerBox = playerWidget(at(newEdit(panel, 150), panel, CONTENT_X + 54, -28 - TOP_PAD), CONTENT_X + 54, -28 - TOP_PAD)
  ui.playerBox:SetScript("OnTextChanged", function() refresh() end)
  playerWidget(at(newButton(panel, L("Target"), 70, fillFromTarget), panel, CONTENT_X + 212, -28 - TOP_PAD), CONTENT_X + 212, -28 - TOP_PAD)
  playerWidget(at(newButton(panel, L("Me"), 50, function() setPlayer(ns.playerName()) end), panel, CONTENT_X + 286, -28 - TOP_PAD), CONTENT_X + 286, -28 - TOP_PAD)
  playerWidget(at(newButton(panel, L("Group..."), 84, showPicker), panel, CONTENT_X + 340, -28 - TOP_PAD), CONTENT_X + 340, -28 - TOP_PAD)

  for i, def in ipairs(TAB_DEFS) do
    local page = CreateFrame("Frame", nil, panel)
    page:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X, -PAGE_TOP)
    page:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -22 - RIGHT_PAD, 44)
    def.build(page)
    -- The page and every part of it that places its own buttons (the group form, a scrolled page).
    for _, parent in ipairs(placedParents) do settleRows(parent) end
    placedParents = {}
    page:Hide()
    local tabButton = skinNav(newButton(panel, L(def.label or def.name), 132, function() activateTab(i) end, 22), "tab")
    ui.tabs[i] = { name = def.name, label = def.label, hint = def.hint, group = def.group, officer = def.officer, leader = def.leader, module = def.module, lootModes = def.lootModes, byMode = def.byMode, usesPlayer = def.usesPlayer, link = def.link, available = def.available, page = page, button = tabButton }
    tabButton:SetScript("OnEnter", function(self)
      if not GameTooltip then return end
      -- To the left of the sidebar, so the tooltip never covers the page being read. A section button (9.5.4) sits in a row
      -- at the top of the page: its tooltip goes below it, not over its neighbours.
      local inRow = false
      for _, entry in ipairs(ui.sectionLayout or {}) do if entry.name == def.name then inRow = true end end
      GameTooltip:SetOwner(self, inRow and "ANCHOR_BOTTOM" or "ANCHOR_LEFT")
      GameTooltip:AddLine(tabLabel(def))
      if def.hint then GameTooltip:AddLine(tabHint(def), 1, 1, 1) end
      GameTooltip:Show()
    end)
    tabButton:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  end

  -- Latest addon message, so results show here instead of only in chat.
  ui.status = newLabel(panel, "", "GameFontHighlightSmall")
  ui.status:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", CONTENT_X, 18)
  ui.status:SetWidth(PAGE_WIDTH - 230) -- room for the page's action buttons at the bottom right
  ui.status:SetHeight(24)
  ns.onMessage = function(text)
    if ui.capture then ui.capture[#ui.capture + 1] = text end
    if ui.status then ui.status:SetText(text) end
  end
  ns.onSetupChange = function() refresh() end
  ns.onGamesChange = function() refresh() end
  ns.onBiddingChange = function() refresh() end
  ns.onCouncilChange = function() refresh() end
  ns.onLootChange = function() ui.lastOfficer = nil; refresh() end
  ns.onRecipesChange = function() refresh() end
  ns.onReserveChange = function() refresh() end
  ns.onCalendarChange = function() refresh() end
  ns.onDungeonChange = function() refresh() end
  ns.onModulesChange = function() refresh() end
  ns.onPeerReadiness = function() if readyTabOpen() then refresh() end end

  -- Targeting a player while the window is open fills the Player field.
  panel:RegisterEvent("PLAYER_TARGET_CHANGED")
  panel:SetScript("OnEvent", function()
    if UnitExists("target") and UnitIsPlayer("target") and not ui.playerBox:HasFocus() then
      setPlayer(ns.util.unitKey("target"))
    end
  end)
  -- The save button follows the window: placed, shown and hidden with it (out of combat), tracking a drag or a scale change.
  function ui.updateSendButton()
    local button = ui.sidebarSave
    if not button or not panel then return end
    local tab = ui.tabs[ui.currentTab or 0]
    local wanted = panel:IsShown() and not (tab and READ_ONLY_PAGES[tab.name])
    if InCombatLockdown and InCombatLockdown() then
      -- A secure frame is not touched in combat (it would be refused). The button was hidden when combat began (see below)
      -- and stays hidden, so nothing invisible can be clicked; a plain label says why, and the button comes back afterwards.
      if ui.sendWait then if wanted then ui.sendWait:Show() else ui.sendWait:Hide() end end
      ui.sendPending = true
      return
    end
    ui.sendPending = false
    if ui.sendWait then ui.sendWait:Hide() end
    if not wanted then button:Hide() return end
    local left, bottom = panel:GetLeft(), panel:GetBottom()
    if type(left) == "number" and type(bottom) == "number" then
      local panelScale = panel.GetEffectiveScale and panel:GetEffectiveScale() or 1
      local uiScale = UIParent.GetEffectiveScale and UIParent:GetEffectiveScale() or 1
      if button.SetScale and uiScale and uiScale > 0 then button:SetScale(panelScale / uiScale) end
      button:ClearAllPoints()
      button:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", left + 18, bottom + 40)
      ui.sendPlaced = { left, bottom, panelScale }
    end
    button:Show()
  end
  ui.sendWait = newLabel(panel, L("Save: available after combat"), "GameFontDisableSmall")
  ui.sendWait:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", 24, 46)
  ui.sendWait:SetWidth(SIDEBAR_WIDTH - 24)
  ui.sendWait:Hide()
  do
    local follow, since = CreateFrame("Frame", "GuildedSendButtonFollower"), 0
    follow:RegisterEvent("PLAYER_REGEN_ENABLED")
    follow:RegisterEvent("PLAYER_REGEN_DISABLED")
    follow:SetScript("OnEvent", function(_, event)
      if event == "PLAYER_REGEN_DISABLED" then
        -- Fires just before the combat lockdown, while a protected frame can still be hidden: every time, whatever the window
        -- is doing. It stays hidden for the whole fight.
        if ui.sidebarSave then pcall(ui.sidebarSave.Hide, ui.sidebarSave) end
        ui.sendPlaced = nil
        ui.sendPending = true
        local tab = ui.tabs[ui.currentTab or 0]
        if ui.sendWait and panel:IsShown() and not (tab and READ_ONLY_PAGES[tab.name]) then ui.sendWait:Show() end
      else
        ui.updateSendButton()
      end
    end)
    -- Every frame while the window is dragged (no catching up), otherwise a cheap check a few times a second for
    -- other moves (a scale change, another addon). Never in combat: the button is hidden for the fight.
    follow:SetScript("OnUpdate", function(_, elapsed)
      since = since + (elapsed or 0)
      if not panel:IsShown() or (InCombatLockdown and InCombatLockdown()) then return end
      if not ui.sendDragging and since < 0.15 then return end
      since = 0
      local placed = ui.sendPlaced
      local left, bottom = panel:GetLeft(), panel:GetBottom()
      local scale = panel.GetEffectiveScale and panel:GetEffectiveScale() or 1
      if not placed or placed[1] ~= left or placed[2] ~= bottom or placed[3] ~= scale then ui.updateSendButton() end
    end)
  end
  panel:SetScript("OnHide", function() if ui.updateSendButton then ui.updateSendButton() end end)
  panel:SetScript("OnShow", function()
    ui.lastOfficer = nil -- re-check rank and modules every time the window opens
    -- Reopening the window does not show an old result (such as a diagnostics line).
    if ui.status then ui.status:SetText("") end
    if UnitExists("target") and UnitIsPlayer("target") then
      setPlayer(ns.util.unitKey("target"))
    elseif ui.playerBox:GetText() == "" then
      setPlayer(ns.playerName())
    end
    refresh()
    ui.updateSendButton()
  end)
  -- Long pages (standings, crafting, the officer pages) scroll in this frame.
  ui.guildScroll = ns.skinned("scrollBar", CreateFrame("ScrollFrame", nil, panel, "UIPanelScrollFrameTemplate"))
  ui.guildScroll:SetPoint("TOPLEFT", panel, "TOPLEFT", CONTENT_X, -PAGE_TOP)
  ui.guildScroll:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -28 - RIGHT_PAD, 44)
  enableWheel(ui.guildScroll, function() return ui.guildScrollRange or 0 end)
  ui.guildScroll:SetScript("OnSizeChanged", function() if updateGuildScroll then updateGuildScroll() end end)
  -- The Crafting page knows its exact height: while it fits, the template must not show its bar again or keep the page
  -- moved when the game re-measures a frame later (the bar stayed after the form shrank back, in-game test, 12 Dec 2026).
  ui.guildScroll.exactFit = function()
    local tab = ui.tabs and ui.tabs[ui.currentTab or 0]
    return tab ~= nil and tab.name == "Crafting"
  end
  if ui.guildScroll.HookScript then
    pcall(ui.guildScroll.HookScript, ui.guildScroll, "OnScrollRangeChanged", function(self)
      if (ui.guildScrollRange or 0) > 1 or not self.exactFit() then return end
      local bar = type(self.ScrollBar) == "table" and self.ScrollBar or nil
      if bar and bar.Hide then bar:Hide() end
      if (self:GetVerticalScroll() or 0) ~= 0 then self:SetVerticalScroll(0); ns.resetScrollWanted(self) end
    end)
  end
  ui.guildScroll:Hide()

  -- Shift-clicking an item normally inserts its link into chat; also put it
  -- in our Item box when that box is selected. hooksecurefunc runs after the
  -- original and never replaces it, so it cannot taint Blizzard's code.
  if hooksecurefunc and ChatEdit_InsertLink then
    hooksecurefunc("ChatEdit_InsertLink", function(link)
      if not link then return end
      for _, box in ipairs(itemBoxes) do
        if box:HasFocus() then box:Insert(link) return end
      end
    end)
  end

  -- Escape closes the window like other dialogs.
  if UISpecialFrames then table.insert(UISpecialFrames, "GuildedPanel") end

  local s = settings()
  ui.currentTab = 1
  for i, tab in ipairs(ui.tabs) do
    if s and s.panelTab == tab.name then ui.currentTab = i end
  end
  panel:Hide()
end

local selectTabByNameNow
function ui.selectTabByName(name)
  -- 9.2: Announcements and Info and data are parts of Settings now; the old names still open it.
  -- Showing the page resets Settings to its general view, so the Advanced view is chosen after the tab is shown.
  if name == "Announcements" or name == "Info" then
    local advanced = name == "Info"
    selectTabByNameNow("Tools")
    if ui.showAdvanced then ui.showAdvanced(advanced) end
    return
  end
  return selectTabByNameNow(name)
end
selectTabByNameNow = function(name)
  if name == "Loot" and ns.loot and ns.loot.mode then
    local mode = ns.loot.mode()
    if mode == "RESERVE" then name = "Reserves" elseif mode == "COUNCIL" or mode == "PRIORITY" or mode == "MS_OS_PLUS1" then name = "Council" end
  end
  -- 9.6.8: the old season names open the Dungeons page of this window on My season.
  local dungeonTab
  if name == "Season" or name == "Scores" then name, dungeonTab = "Dungeons", "season" end
  for i, tab in ipairs(ui.tabs) do
    if tab.name == name then
      if not panel:IsShown() then panel:Show(); ui.lastOfficer = nil; refresh() end
      -- 9.5.4: Roster admin is a window of its own; the entry opens the window, there is no page in between (Dungeons is a page again since 9.6.8).
      if tab.link and tabListed(tab, ns.isOfficer()) then tab.link(); return end
      if tab.visible then
        if ns.util.closeCovering then ns.util.closeCovering() end
        selectTab(i)
      end
      local pane = dungeonTab and ns.dungeonScorePanel and ns.dungeonScorePanel.embedded
      if pane and pane.setTab then pane.setTab(dungeonTab) end
      return
    end
  end
end

-- The Advanced view of Settings (the game options' "Info, data and developer tools" button).
function ns.openAdvancedSettings()
  if InCombatLockdown and InCombatLockdown() then return end
  ns.openToolsPage("Tools")
  if ui.showAdvanced then ui.showAdvanced(true) end
end

-- Opens the Guilded window on the page it showed last (the dungeons page's "< Guilded" button uses it).
function ns.openGuildedWindow()
  if InCombatLockdown and InCombatLockdown() then return end
  if not panel then buildPanel() end
  local tab = ui.tabs[ui.currentTab or 1]
  ns.openToolsPage(tab and tab.name or "Home")
end

-- Opens one page of the tools by name (the setup window's "Set up my guild" uses it).
function ns.openToolsPage(name)
  if InCombatLockdown and InCombatLockdown() then return end
  if not panel then buildPanel() end
  if not panel:IsShown() then panel:Show(); ui.lastOfficer = nil; refresh() end
  ui.selectTabByName(name)
end

-- /guilded debug scroll: numbers for a page that will not scroll (no /script needed).
local function fmt(value)
  if type(value) == "number" then return string.format("%.1f", value) end
  return tostring(value)
end
local function scrollDebug()
  local scroll = ui.guildScroll
  local tab = ui.tabs[ui.currentTab or 0]
  if not scroll or not tab then ns.message(L("Scroll debug: open a long page first (Guild, Standings).")); return end
  local page = tab.page
  local function call(frame, name, ...)
    if not frame or type(frame[name]) ~= "function" then return "n/a" end
    local ok, a, b = pcall(frame[name], frame, ...)
    if not ok then return "error" end
    return b ~= nil and (fmt(a) .. "/" .. fmt(b)) or fmt(a)
  end
  local bar = scroll.ScrollBar
  local lines = {
    string.format("scroll debug, page %s: viewport h=%s w=%s top=%s bottom=%s scale=%s", tostring(tab.name),
      call(scroll, "GetHeight"), call(scroll, "GetWidth"), call(scroll, "GetTop"), call(scroll, "GetBottom"), call(scroll, "GetEffectiveScale")),
    string.format("page h=%s top=%s bottom=%s scale=%s isChild=%s", call(page, "GetHeight"), call(page, "GetTop"), call(page, "GetBottom"),
      call(page, "GetEffectiveScale"), tostring(scroll.GetScrollChild and scroll:GetScrollChild() == page)),
    string.format("estimated range=%s engine range=%s offset=%s", fmt(ui.guildScrollRange), call(scroll, "GetVerticalScrollRange"), call(scroll, "GetVerticalScroll")),
    string.format("scrollbar min/max=%s value=%s step=%s shown=%s", call(bar, "GetMinMaxValues"), call(bar, "GetValue"), call(bar, "GetValueStep"), call(bar, "IsShown")),
    string.format("panel top=%s bottom=%s", call(panel, "GetTop"), call(panel, "GetBottom")),
  }
  local wheel = wheelState[scroll]
  lines[#lines + 1] = wheel and string.format("wheel ticks=%d last: delta=%s from=%s target=%s range=%s after=%s bar=%s", wheel.n, fmt(wheel.delta), fmt(wheel.from), fmt(wheel.target), fmt(wheel.range), fmt(wheel.after), fmt(wheel.bar))
    or "wheel: our handler has not run yet (scroll with the mouse over the page, then run this again)"
  local pageTop = type(page.GetTop) == "function" and page:GetTop()
  local function below(widget)
    local bottom = widget and widget.GetBottom and widget:GetBottom()
    if type(pageTop) == "number" and type(bottom) == "number" then return fmt(pageTop - bottom) end
    return "n/a"
  end
  for _, line in ipairs(lines) do ns.message(line) end
end
ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers.debug = function(args)
  if args[1] == "scroll" then scrollDebug() else ns.message(L("/guilded debug scroll")) end
end

local function togglePanel()
  local ok, err = pcall(function()
    if not panel then buildPanel() end
    if panel:IsShown() then
      panel:Hide()
    else
      panel:Show()
      if ui.currentTab then selectTab(ui.currentTab) end
    end
  end)
  if not ok then ns.message(L("Tools window failed to open:") .. " " .. tostring(err)) end
end

-- Minimap button shortcuts (8.5.0):
--   Left          the window, on the page last used
--   Right         a short menu: dungeons, call for help, settings
--   Shift + right call for help (works in combat: the one shortcut that matters during a gank)
local function modifier(name)
  local fn = _G["Is" .. name .. "KeyDown"]
  return fn and fn() and true or false
end

local function inCombat()
  return (InCombatLockdown and InCombatLockdown()) and true or false
end

local function openPage(name)
  if ns.openToolsPage then ns.openToolsPage(name) end
end

local function openDungeons()
  if ns.dungeonScorePanel and ns.dungeonScorePanel.open then ns.dungeonScorePanel.open("run") else openPage("Open raids") end
end

-- The quick menu: label, then what it does.
local function quickMenuItems()
  local items = {
    { "Dungeons", openDungeons }
  }
  if ns.callForHelp and ns.callForHelp.open then table.insert(items, { "Call for help", function() ns.callForHelp.open() end }) end
  -- (9.3.4) Same as the Change layer button on the Layer invite tab: asks guildmates on your continent for an invite
  -- (module.ask prints its own confirmation or the reason it cannot ask). A plain click on a normal button: nothing protected.
  if ns.layerInvite and ns.layerInvite.ask then table.insert(items, { "Layer invite", function() ns.layerInvite.ask() end }) end
  -- (9.4) The To invite window (/guilded invites), only for a player whose rank can invite to the guild.
  local queue = ns.inviteQueue
  if queue and queue.open and queue.canInvite and queue.canInvite() then table.insert(items, { "Guild invites", function() queue.open() end }) end
  table.insert(items, { "Settings", function() openPage("Tools") end })
  return items
end

local quickMenu
local function hideQuickMenu()
  if quickMenu then quickMenu:Hide() end
  if quickMenu and quickMenu.catcher then quickMenu.catcher:Hide() end
end

local function showQuickMenu()
  hideQuickMenu()
  local items = quickMenuItems()
  if not quickMenu then
    quickMenu = CreateFrame("Frame", "GuildedQuickMenu", UIParent, "BackdropTemplate")
    quickMenu:SetFrameStrata("DIALOG")
    quickMenu:SetClampedToScreen(true)
    ns.skinned("frame", quickMenu, "panel")
    if quickMenu.SetBackdrop and not rawget(quickMenu, "guildedFrameSkin") then
      quickMenu:SetBackdrop({ bgFile = "Interface\\Tooltips\\UI-Tooltip-Background", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
        tile = true, tileSize = 16, edgeSize = 12, insets = { left = 3, right = 3, top = 3, bottom = 3 } })
      quickMenu:SetBackdropColor(0.05, 0.05, 0.07, 0.95)
    end
    -- A click anywhere else closes the menu.
    quickMenu.catcher = CreateFrame("Button", nil, UIParent)
    quickMenu.catcher:SetAllPoints(UIParent)
    quickMenu.catcher:SetFrameStrata("DIALOG")
    quickMenu.catcher:SetFrameLevel(1)
    quickMenu.catcher:RegisterForClicks("AnyUp")
    quickMenu.catcher:SetScript("OnClick", hideQuickMenu)
    -- However the menu closes (Escape, an item, a click elsewhere), the full-screen catcher goes
    -- with it; otherwise it would swallow the next click on the minimap button.
    quickMenu:SetScript("OnHide", function() if quickMenu.catcher then quickMenu.catcher:Hide() end end)
    quickMenu.buttons = {}
    if UISpecialFrames then table.insert(UISpecialFrames, "GuildedQuickMenu") end
  end
  local height = 20
  for i, item in ipairs(items) do
    local b = quickMenu.buttons[i]
    if not b then
      b = CreateFrame("Button", nil, quickMenu)
      b:SetSize(172, 22)
      b.text = b:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
      b.text:SetPoint("LEFT", 8, 0)
      b:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
      quickMenu.buttons[i] = b
    end
    b:ClearAllPoints()
    b:SetPoint("TOPLEFT", quickMenu, "TOPLEFT", 9, -10 - (i - 1) * 22)
    b.text:SetText(L(item[1]))
    local action = item[2]
    b:SetScript("OnClick", function()
      hideQuickMenu()
      if inCombat() then ns.message(L("Not in combat.")) return end
      action()
    end)
    b:Show()
    height = height + 22
  end
  for i = #items + 1, #quickMenu.buttons do quickMenu.buttons[i]:Hide() end
  quickMenu:SetSize(190, height)
  quickMenu:ClearAllPoints()
  if button then quickMenu:SetPoint("TOPRIGHT", button, "BOTTOMLEFT", 8, 8) else quickMenu:SetPoint("CENTER") end
  quickMenu.catcher:Show()
  quickMenu:Show()
  if quickMenu.Raise then quickMenu:Raise() end
end

-- What a click does. Returns a name for the action (the tests read it). In combat only the plain
-- left click (toggling Guilded's own window) works; everything else says so and does nothing.
local function minimapClick(mouseButton)
  if mouseButton == "RightButton" and modifier("Shift") then
    if ns.callForHelp and ns.callForHelp.open then ns.callForHelp.open() return "help" end
    return "unavailable"
  elseif mouseButton == "RightButton" then
    if inCombat() then ns.message(L("Not in combat.")) return "blocked" end
    showQuickMenu()
    return "menu"
  end
  togglePanel()
  return "window"
end
ns.minimapClick = minimapClick

-- The tooltip: every shortcut, then live status.
local function fillTooltip(tip)
  tip = tip or GameTooltip
  tip:AddLine("Guilded")
  tip:AddLine(L("Left-click: open the tools window"), 1, 1, 1)
  tip:AddLine(L("Right-click: quick menu"), 1, 1, 1)
  if ns.callForHelp and ns.callForHelp.open then tip:AddLine(L("Shift-right-click: call for help"), 1, 0.5, 0.4) end
  local waiting = ns.syncNow and ns.syncNow.isDirty and ns.syncNow.isDirty()
  if waiting then tip:AddLine(L("Saved when you log out. To save now, type /reload."), 1, 0.82, 0.2) end
  -- (9.3.9) Runs waiting for the companion are shown here instead of in chat.
  local runs = ns.dungeon and ns.dungeon.waitingRuns and ns.dungeon.waitingRuns()
  if runs and #runs > 0 then
    tip:AddLine(string.format(L("%d dungeon run(s) waiting for the companion (%s for help)."), #runs, "/guilded companion"), 1, 0.82, 0.2)
  end
end

-- ---------------------------------------------------------------------
-- Minimap button
-- ---------------------------------------------------------------------

local function place(angle)
  local width = Minimap and Minimap.GetWidth and Minimap:GetWidth()
  if type(width) ~= "number" or width < 50 then width = 140 end
  local radius = (width / 2) + RADIUS_PAD
  button:ClearAllPoints()
  button:SetPoint("CENTER", Minimap, "CENTER", math.cos(angle) * radius, math.sin(angle) * radius)
end

local function cursorAngle()
  local mx, my = Minimap:GetCenter()
  local cx, cy = GetCursorPosition()
  local scale = Minimap:GetEffectiveScale()
  return atan2(cy / scale - my, cx / scale - mx)
end

local function buildButton()
  button = CreateFrame("Button", "GuildedMinimapButton", Minimap)
  button:SetWidth(32)
  button:SetHeight(32)
  button:SetFrameStrata("MEDIUM")
  button:SetFrameLevel(8)
  -- Anchored and shown before anything that could fail: a half-built button with no anchor is
  -- invisible, and that is how it was lost on one client (8.5 test, French Forever).
  pcall(place, DEFAULT_ANGLE)
  button:Show()

  local icon = button:CreateTexture(nil, "ARTWORK")
  icon:SetTexture(ICON)
  icon:SetWidth(20)
  icon:SetHeight(20)
  icon:SetPoint("TOPLEFT", button, "TOPLEFT", 7, -5)

  local border = button:CreateTexture(nil, "OVERLAY")
  border:SetTexture("Interface\\Minimap\\MiniMap-TrackingBorder")
  border:SetWidth(53)
  border:SetHeight(53)
  border:SetPoint("TOPLEFT", button, "TOPLEFT", 0, 0)

  pcall(button.SetHighlightTexture, button, "Interface\\Minimap\\UI-Minimap-ZoomButton-Highlight")
  pcall(button.RegisterForClicks, button, "LeftButtonUp", "RightButtonUp")
  pcall(button.RegisterForDrag, button, "LeftButton")
  button:SetScript("OnClick", function(_, mouseButton)
    minimapClick(mouseButton)
  end)
  button:SetScript("OnEnter", function(self)
    GameTooltip:SetOwner(self, "ANCHOR_LEFT")
    fillTooltip()
    GameTooltip:AddLine(L("Drag: move this button"), 1, 1, 1)
    GameTooltip:Show()
  end)
  button:SetScript("OnLeave", function() GameTooltip:Hide() end)
  button:SetScript("OnDragStart", function(self)
    self:SetScript("OnUpdate", function()
      local angle = cursorAngle()
      place(angle)
      local s = settings()
      if s then s.minimapAngle = angle end
    end)
  end)
  button:SetScript("OnDragStop", function(self) self:SetScript("OnUpdate", nil) end)
end

-- The saved angle and hidden state, once the saved settings exist (they may not at first login).
local function applySettings()
  if not button then return end
  local s = settings()
  if not s then return end
  -- A position saved at the old default was never a choice: move it once. A dragged spot stays.
  if not s.minimapAngleMoved then
    s.minimapAngleMoved = true
    if type(s.minimapAngle) == "number" and math.abs(s.minimapAngle - OLD_DEFAULT_ANGLE) < 0.02 then s.minimapAngle = nil end
  end
  pcall(place, s.minimapAngle or DEFAULT_ANGLE)
  if s.minimapHidden then button:Hide() else button:Show() end
end

local buildError
local function init()
  if built then return end
  built = true
  local ok, err = pcall(buildButton)
  if not ok then
    buildError = tostring(err)
    if ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "minimap button: " .. buildError) end
  end
  applySettings()
end

-- /guilded minimap show|hide|reset  and  /guilded menu
ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["menu"] = function(args)
  local action = string.lower(args and args[1] or "")
  if action ~= "scale" then togglePanel() return end
  local s = settings()
  if not s then return end
  local wanted = string.lower(args[2] or "")
  local scale = tonumber(s.panelScale) or 1
  if wanted == "bigger" then scale = scale + 0.1
  elseif wanted == "smaller" then scale = scale - 0.1
  elseif wanted == "reset" then scale = 1; s.panelPoint = nil
  elseif tonumber(wanted) then scale = tonumber(wanted)
  else ns.message(L("/guilded menu scale bigger | smaller | reset | <0.6 to 1.5>")) return end
  scale = math.max(0.6, math.min(1.5, math.floor(scale * 10 + 0.5) / 10))
  s.panelScale = scale ~= 1 and scale or nil
  if panel then
    if panel.SetScale then panel:SetScale(scale) end
    settlePages()
    ui.lastOfficer = nil; refresh() -- the page tabs and the player field are measured again too
    if wanted == "reset" then panel:ClearAllPoints(); panel:SetPoint("CENTER") end
  end
  ns.message(string.format(L("Window size: %d%%."), math.floor(scale * 100 + 0.5)))
end

-- The key binding (Bindings.xml: Options > Keybindings > Guilded).
BINDING_HEADER_GUILDED = "Guilded"
BINDING_NAME_GUILDED_TOGGLE = L("Open or close the Guilded window")
function Guilded_ToggleWindow() togglePanel() end
ns.commandHandlers["minimap"] = function(args)
  local action = string.lower(args[1] or "")
  local s = settings()
  if not built then pcall(init) end
  if not button or not s then
    ns.message(L("The minimap button is not ready yet.") .. (buildError and (" " .. buildError) or "") .. " " .. L("Open the window with /guilded menu."))
    return
  end
  -- Says what happened: it must never be silent (a hidden button looks like a broken command).
  local function shown()
    if button.IsVisible and button:IsVisible() then ns.message(L("Minimap button shown. Drag it to move it.")) return end
    -- The minimap itself is hidden (another addon's interface): put the button on the screen edge.
    pcall(function()
      button:SetParent(UIParent)
      button:ClearAllPoints()
      button:SetPoint("TOPRIGHT", UIParent, "TOPRIGHT", -40, -140)
      button:Show()
    end)
    ns.message(L("The minimap is hidden, so the button was put at the top right of the screen. Open the window with /guilded menu."))
  end
  if action == "hide" then
    s.minimapHidden = true
    button:Hide()
    ns.message(L("Minimap button hidden. /guilded minimap show brings it back."))
  elseif action == "show" then
    s.minimapHidden = false
    button:Show()
    shown()
  elseif action == "reset" then
    s.minimapHidden = false
    s.minimapAngle = DEFAULT_ANGLE
    place(DEFAULT_ANGLE)
    button:Show()
    shown()
  else
    ns.message(L("/guilded minimap show | hide | reset   (or /guilded menu to open the tools window)"))
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded minimap show||hide||reset - the minimap button")

-- The Addon Compartment (the addon list under the minimap on newer clients; Guilded.toc names
-- these functions): same actions as the minimap button, so hiding that button loses nothing.
function Guilded_OnAddonCompartmentClick(_, mouseButton)
  minimapClick(mouseButton)
end
-- The compartment calls these from Blizzard's own code, so they use a tooltip of Guilded's own: filling and showing the
-- game's GameTooltip here ran the game's tooltip code under Guilded's taint (13 Nov 2026). The minimap button's own
-- hover above is Guilded's frame and keeps GameTooltip.
local compartmentTip
local function compartmentTooltip()
  if compartmentTip ~= nil then return compartmentTip or nil end
  compartmentTip = false
  if CreateFrame then
    local ok, frame = pcall(CreateFrame, "GameTooltip", "GuildedCompartmentTooltip", UIParent, "GameTooltipTemplate")
    if ok and type(frame) == "table" then compartmentTip = frame end
  end
  return compartmentTip or nil
end
function Guilded_OnAddonCompartmentEnter(_, anchor)
  local tip = compartmentTooltip()
  if not tip then return end
  pcall(function()
    tip:SetOwner(anchor or UIParent, "ANCHOR_LEFT")
    fillTooltip(tip)
    tip:Show()
  end)
end
function Guilded_OnAddonCompartmentLeave()
  if compartmentTip and compartmentTip.Hide then compartmentTip:Hide() end
end

-- Wait until the world has loaded so Core.lua's saved settings exist.
local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_ENTERING_WORLD")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function(_, event)
  local ok, err = pcall(init)
  if not ok then ns.message(L("Minimap button failed to load:") .. " " .. tostring(err)) end
  -- First login on a new PC: the saved settings can appear after the world loads.
  if event == "PLAYER_LOGIN" and C_Timer and C_Timer.After then
    C_Timer.After(5, function() pcall(applySettings) end)
  end
end)

-- Keep guild integration in this established TOC entry so /reload loads updates.
do
-- A non-secure side tab in the guild window and a button in the calendar: both open the Guilded window.
-- Never add a display mode to Blizzard's own registry.
local addonName, ns = ...
local view = {}
ns.guildPanel = view

-- The game's own side tabs of the guild window. WoW Forever also shows GuildPreferredPlaySettingsTab under Info: left out,
-- the Guilded tab was docked at its exact place and drawn under it (seen in game, 6 December 2026).
view.TAB_NAMES = { "ChatTab", "RosterTab", "GuildBenefitsTab", "GuildInfoTab", "GuildPreferredPlaySettingsTab" }

function view.attach()
  if view.tab or (InCombatLockdown and InCombatLockdown()) then return end
  local host = CommunitiesFrame or GuildFrame
  if not host then return end
  local nativeUI = ns.nativeUI
  if not nativeUI then return end
  -- (5 Dec 2026) A fifth side tab, the same size and the same gap as the game's four tabs, directly under the last one
  -- (Modules/NativeUI.lua). Docked again each time the window opens, as the game shows or hides some of its tabs then.
  -- With no native tab found it keeps the old place. Self-drawn like the Social window's tab: on WoW Forever the game's
  -- CommunitiesFrameTabTemplate drew nothing for an addon's tab (checked in game, 5 December 2026).
  local tab = nativeUI.sideTab(host, {
    icon = ICON, title = "Guilded", text = "Open the Guilded window",
    onClick = function() if ns.openToolsPage then ns.openToolsPage("Guild overview") end end,
  })
  view.tab = tab
  view.place = nativeUI.keepDocked(tab, host, {
    names = view.TAB_NAMES, trustNames = true, spacing = 20,
    fallback = function(t) t:SetPoint("BOTTOMLEFT", host, "BOTTOMRIGHT", 0, 16) end,
  })
  tab:Show()
end

local events = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "ADDON_LOADED", "PLAYER_REGEN_ENABLED", "GUILD_ROSTER_UPDATE" }) do events:RegisterEvent(event) end
events:SetScript("OnEvent", function()
  local ok, err = pcall(function()
    view.attach()
    if CalendarFrame and not view.calendarTab and not (InCombatLockdown and InCombatLockdown()) then
      local host = CalendarFrame
      -- (5 Dec 2026) Officers get the Calendar page; members the raid sign-up (Guilded's raid nights). Guilded's raid nights
      -- are not drawn into the game's calendar days: its day buttons are the game's own, redrawn by protected calendar code,
      -- and writing on them from an addon risks blocking event creation, so the button is the safe way in.
      view.calendarTab = newButton(host, "Guilded", 100, function()
        if (InCombatLockdown and InCombatLockdown()) or not ns.openToolsPage then return end
        ns.openToolsPage((ns.isOfficer() and moduleOn("calendar")) and "Calendar" or "Signups")
      end)
      -- Above the calendar's right corner: beside it, the button covered the title of the game's event window (seen 31 Dec 2026).
      view.calendarTab:SetPoint("BOTTOMRIGHT", host, "TOPRIGHT", -4, 0)
      if view.calendarTab.SetClampedToScreen then view.calendarTab:SetClampedToScreen(true) end
      tip(view.calendarTab, function()
        return (ns.isOfficer() and moduleOn("calendar")) and "Guilded calendar: raid nights and guild events."
          or "Guilded raid nights: sign up for the next raid."
      end)
    end
    if view.calendarTab then
      if (ns.isOfficer() and moduleOn("calendar")) or moduleOn("raidsignup") then view.calendarTab:Show() else view.calendarTab:Hide() end
    end
  end)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "guild panel: " .. tostring(err)) end
end)

end
