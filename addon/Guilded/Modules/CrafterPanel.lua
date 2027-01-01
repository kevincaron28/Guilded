-- The Guild crafters panel (11 Dec 2026, owner: "when clicking Guild crafters it opens a copy paste window, pretty useless").
-- The button under a profession window opens this panel beside it: who in the guild can craft the selected recipe, online
-- or when last seen, their skill in that profession and where they are, with one click to whisper them, invite them to a
-- group or place a craft request (CraftOrders.lua). With no recipe picked, or nobody known for it, it lists everyone who
-- shared that profession. It follows the recipe you click in the profession window while it is open.
--
-- Plain frames only (no secure templates): safe to show in combat. The whisper is one chat line sent from inside the
-- click (ns.comm.chat, the global budget); the party invite goes through util.inviteButton (copy box when the game refuses).
-- Never writes to the game's chat box (Util.lua: that taints /invite).
local addonName, ns = ...
ns = ns or {}

local panelMod = { rows = {} }
ns.crafterPanel = panelMod

local function L(text) return ns.L and ns.L(text) or text end
local function secret(value) return ns.isSecret and ns.isSecret(value) or false end

local WIDTH = 480
local ROW_H = 36
local VISIBLE_ROWS = 8
local HEADER_H = 96
local FOOTER_H = 44
local BUTTON_W = 70
local GOLD = "|cffffd100"
local GREY = "|cff9d9d9d"
local GREEN = "|cff40ff40"

-- ---------------------------------------------------------------------
-- What the panel shows (no frames: tested on its own)
-- ---------------------------------------------------------------------

-- The profession the open window shows, in the game's language, or nil.
function panelMod.currentProfession(kind)
  local ok, name = pcall(function()
    if kind == "craft" then
      if GetCraftDisplaySkillLine then return (GetCraftDisplaySkillLine()) end
      if GetCraftSkillLine then return (GetCraftSkillLine(1)) end
    elseif kind == "modern" then
      local info = C_TradeSkillUI and C_TradeSkillUI.GetBaseProfessionInfo and C_TradeSkillUI.GetBaseProfessionInfo()
      return type(info) == "table" and info.professionName or nil
    elseif GetTradeSkillLine then
      return (GetTradeSkillLine())
    end
  end)
  if ok and type(name) == "string" and name ~= "" and name ~= "UNKNOWN" and not secret(name) then return name end
  return nil
end

-- Guild roster facts by stored name: { class = "MAGE", zone = "Orgrimmar", rank = "Officer", level = 60 }.
local function rosterFacts()
  local facts = {}
  if not (GetNumGuildMembers and GetGuildRosterInfo) then return facts end
  local okCount, count = pcall(GetNumGuildMembers)
  if not okCount or type(count) ~= "number" then return facts end
  for i = 1, math.min(count, 1000) do
    local ok, name, rank, _, level, _, zone, _, _, _, _, class = pcall(GetGuildRosterInfo, i)
    if ok and type(name) == "string" and not secret(name) then
      local key = ns.normalizeName and ns.normalizeName(name) or name
      if key then
        facts[key] = { rank = type(rank) == "string" and rank or nil, level = type(level) == "number" and level or nil,
          zone = type(zone) == "string" and zone ~= "" and zone or nil, class = type(class) == "string" and class or nil }
      end
    end
  end
  return facts
end
panelMod.rosterFacts = rosterFacts

-- A crafter's skill in one profession (from the readiness digests guildmates share, yours live), or nil.
function panelMod.skillFor(name, profession)
  local rp = ns.rosterProfessions
  if not (rp and rp.skillsFor and profession) then return nil end
  local wanted = ns.util and ns.util.professionName and ns.util.professionName(profession) or profession
  local ok, skills = pcall(rp.skillsFor, name)
  if not ok or type(skills) ~= "table" then return nil end
  for _, s in ipairs(skills) do
    if s.name == wanted and type(s.skill) == "number" and s.skill > 0 then return s.skill end
  end
  return nil
end

-- Everything one open of the panel shows: { mode = "recipe"|"profession"|"empty", key, name, profession, crafters = { ... },
-- online = n, others = n }. `query` is what ClientTools.selectedRecipe returned (an item link, "item:123" or "enchant:42").
function panelMod.build(query, profession)
  local recipes = ns.recipes
  local data = { mode = "empty", crafters = {}, online = 0, others = 0, profession = profession }
  if not recipes then return data end
  local key = query and recipes.keyFromLink and recipes.keyFromLink(query) or nil
  local list = {}
  if key then
    local entry = recipes.entry and recipes.entry(key)
    data.key = key
    data.name = entry and entry.name or (type(query) == "string" and string.match(query, "%[(.-)%]")) or nil
    list = entry and entry.crafters or {}
    if #list > 0 then
      data.mode = "recipe"
      data.profession = list[1].profession or profession
    end
  end
  if #list == 0 and profession and recipes.professionCrafters then
    list = recipes.professionCrafters(profession)
    if #list > 0 then data.mode = "profession" end
    data.unknownRecipe = key ~= nil
  end
  local facts = rosterFacts()
  for _, crafter in ipairs(list) do
    local fact = facts[crafter.name] or {}
    local row = { name = crafter.name, shown = crafter.shown or crafter.name, me = crafter.me, online = crafter.online,
      seenAt = crafter.seenAt, profession = crafter.profession or data.profession, class = fact.class, zone = fact.zone,
      rank = fact.rank, level = fact.level, recipes = crafter.recipes }
    row.skill = panelMod.skillFor(crafter.name, row.profession)
    data.crafters[#data.crafters + 1] = row
    if not row.me then
      data.others = data.others + 1
      if row.online then data.online = data.online + 1 end
    end
  end
  -- You first, then online, then the highest skill, then the most recently seen.
  table.sort(data.crafters, function(x, y)
    if x.me ~= y.me then return x.me end
    if (x.online and true or false) ~= (y.online and true or false) then return x.online and true or false end
    if (x.skill or 0) ~= (y.skill or 0) then return (x.skill or 0) > (y.skill or 0) end
    if (x.seenAt or 0) ~= (y.seenAt or 0) then return (x.seenAt or 0) > (y.seenAt or 0) end
    return x.name < y.name
  end)
  return data
end

-- The rows the list shows now (the Online only filter keeps you and online guildmates).
function panelMod.visible(data, onlineOnly)
  local rows = {}
  for _, row in ipairs(data and data.crafters or {}) do
    if not onlineOnly or row.me or row.online then rows[#rows + 1] = row end
  end
  return rows
end

local function professionLabel(profession)
  if not profession then return nil end
  return ns.util and ns.util.professionLabel and ns.util.professionLabel(profession) or profession
end

-- "Fishing 225": the row's profession and skill, or nil.
function panelMod.skillText(row)
  local prof = professionLabel(row.profession)
  if not prof then return nil end
  return "|cffd8c08a" .. prof .. (row.skill and (" " .. row.skill) or "") .. "|r"
end

-- "online - Orgrimmar - Fishing 225" or "seen 3d ago - Fishing 225" (the row tooltip). withoutSkill: for the row's second
-- line, which puts the skill first (one line each: a wrapped line ran into the next row, seen in game 11 Dec 2026).
function panelMod.statusText(row, withoutSkill)
  local parts = {}
  if row.me then parts[#parts + 1] = GOLD .. L("you") .. "|r"
  elseif row.online then parts[#parts + 1] = GREEN .. L("online") .. "|r" .. (row.zone and (GREY .. " " .. row.zone .. "|r") or "")
  else
    local ago = ns.recipes and ns.recipes.lastSeenText and ns.recipes.lastSeenText(row.name, false, row.seenAt)
    parts[#parts + 1] = GREY .. (ago and string.format(L("seen %s ago"), ago) or L("last seen unknown")) .. "|r"
  end
  local skill = not withoutSkill and panelMod.skillText(row)
  if skill then parts[#parts + 1] = skill end
  return table.concat(parts, GREY .. "  -  |r")
end

-- The item as a whisper writes it: the game's link when it has one, else "[Name]".
function panelMod.itemText(data, query)
  if type(query) == "string" and string.find(query, "|H", 1, true) then return query end
  local key = data and tonumber(data.key)
  local link
  if key and key > 0 then
    pcall(function()
      local info = ns.util and ns.util.getItemInfo
      if info then local _, l = info(key); link = l
      elseif GetItemInfo then local _, l = GetItemInfo(key); link = l end
    end)
  elseif key and key < 0 then
    pcall(function() if GetSpellLink then link = GetSpellLink(-key) end end)
  end
  if type(link) == "string" and link ~= "" and not secret(link) then return link end
  return data and data.name and ("[" .. data.name .. "]") or nil
end

-- What the Whisper button sends: about the recipe when there is one, else about the profession.
function panelMod.whisperText(row, data, query)
  local first = string.match(row.shown or row.name or "", "^(%S+)") or row.shown or "?"
  local item = data and data.mode == "recipe" and panelMod.itemText(data, query) or nil
  if item then return string.format(L("Hi %s! Could you craft %s for me? I can bring the materials."), first, item) end
  local prof = professionLabel(row.profession) or L("your profession")
  return string.format(L("Hi %s! Could you help me with %s? I saw you in the guild's crafters."), first, prof)
end

-- The name a whisper or an invite goes to ("First Last" on WoW Forever, no realm part).
local function target(row)
  local name = row and row.name
  if ns.util and ns.util.bareName then name = ns.util.bareName(name) or name end
  return name
end

function panelMod.whisper(row)
  if not (row and not row.me) then return false end
  local text = panelMod.whisperText(row, panelMod.data, panelMod.query)
  local who = target(row)
  local sent = ns.comm and ns.comm.chat and ns.comm.chat(text, "WHISPER", who) or false
  if sent and ns.message then ns.message(string.format(L("Whispered %s."), row.shown or who)) end
  return sent
end

-- Opens the Crafting page's Request on this recipe, asking this crafter (or anyone when row is nil).
function panelMod.request(row)
  local data = panelMod.data
  if not (data and data.key and ns.craftOrders and ns.craftOrders.openRequest) then return false end
  local entry = { key = data.key, name = data.name, prof = data.profession }
  if row and row.me then row = nil end
  return ns.craftOrders.openRequest(entry, row and row.name, row and row.shown)
end

-- ---------------------------------------------------------------------
-- The panel
-- ---------------------------------------------------------------------
local panel

local function newButton(parent, text, width, onClick, height)
  local b = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate"))
  b:SetWidth(width); b:SetHeight(height or 22)
  b:SetText(L(text))
  if onClick then b:SetScript("OnClick", onClick) end
  return b
end

local function tooltip(widget, lines)
  widget:SetScript("OnEnter", function(self)
    if not GameTooltip then return end
    local list = type(lines) == "function" and lines(self) or lines
    if type(list) ~= "table" or #list == 0 then return end
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    for i, line in ipairs(list) do
      if i == 1 then GameTooltip:AddLine(line) else GameTooltip:AddLine(line, 1, 1, 1, true) end
    end
    GameTooltip:Show()
  end)
  widget:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
end

local function classColour(class)
  local colours = (CUSTOM_CLASS_COLORS or RAID_CLASS_COLORS)
  local c = class and colours and colours[class]
  if type(c) == "table" and type(c.r) == "number" then
    local r, g, b = ns.util.textRGB(c.r, c.g, c.b)
    return string.format("|cff%02x%02x%02x", math.floor(r * 255), math.floor(g * 255), math.floor(b * 255))
  end
  return "|cffffffff"
end

local function rowTooltip(self)
  local row = self.row
  if not row then return nil end
  local lines = { classColour(row.class) .. tostring(row.shown) .. "|r" }
  if row.rank then lines[#lines + 1] = row.rank .. (row.level and (" - " .. string.format(L("level %d"), row.level)) or "") end
  lines[#lines + 1] = panelMod.statusText(row)
  local rp = ns.rosterProfessions
  if rp and rp.lines then
    local ok, more = pcall(rp.lines, row.name)
    if ok and type(more) == "table" then for _, line in ipairs(more) do lines[#lines + 1] = line end end
  end
  if row.recipes then lines[#lines + 1] = GREY .. string.format(L("%d recipes shared"), row.recipes) .. "|r" end
  return lines
end

local function makeRow(parent, index)
  local frame = CreateFrame("Button", nil, parent)
  frame:SetWidth(WIDTH - 40); frame:SetHeight(ROW_H)
  frame:SetPoint("TOPLEFT", parent, "TOPLEFT", 20, -(HEADER_H + (index - 1) * ROW_H))
  local back = frame:CreateTexture(nil, "BACKGROUND")
  back:SetAllPoints(frame)
  if back.SetColorTexture then back:SetColorTexture(1, 1, 1, index % 2 == 0 and 0.04 or 0) end
  pcall(frame.SetHighlightTexture, frame, "Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
  local row = { frame = frame }
  row.name = frame:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  row.name:SetPoint("TOPLEFT", frame, "TOPLEFT", 6, -4)
  row.name:SetWidth(WIDTH - 40 - 3 * (BUTTON_W + 2) - 12); row.name:SetJustifyH("LEFT")
  row.status = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  row.status:SetPoint("TOPLEFT", frame, "TOPLEFT", 6, -20)
  row.status:SetWidth(WIDTH - 40 - 3 * (BUTTON_W + 2) - 12); row.status:SetJustifyH("LEFT")
  for _, text in ipairs({ row.name, row.status }) do
    if text.SetWordWrap then pcall(text.SetWordWrap, text, false) end
    if text.SetMaxLines then pcall(text.SetMaxLines, text, 1) end
  end
  row.request = newButton(frame, "Request", BUTTON_W, function() panelMod.request(frame.row) end)
  row.request:SetPoint("RIGHT", frame, "RIGHT", -2, 0)
  tooltip(row.request, function() return { L("Request"), L("Opens a craft request for this recipe, asking this crafter. It reaches Discord with your next sync.") } end)
  if ns.util and ns.util.inviteButton then
    row.invite = ns.util.inviteButton(frame, "party", L("Invite"), BUTTON_W, 22)
  else
    row.invite = newButton(frame, "Invite", BUTTON_W)
  end
  row.invite:SetPoint("RIGHT", row.request, "LEFT", -2, 0)
  tooltip(row.invite, { L("Invite"), L("Invites them to your group, to trade the item face to face.") })
  row.whisper = newButton(frame, "Whisper", BUTTON_W, function() panelMod.whisper(frame.row) end)
  row.whisper:SetPoint("RIGHT", row.invite, "LEFT", -2, 0)
  tooltip(row.whisper, function()
    local r = frame.row
    if not r then return nil end
    return { L("Whisper"), L("Sends them this whisper:"), GREY .. panelMod.whisperText(r, panelMod.data, panelMod.query) .. "|r" }
  end)
  tooltip(frame, rowTooltip)
  frame:EnableMouseWheel(true)
  frame:SetScript("OnMouseWheel", function(_, delta) panelMod.scroll(delta) end)
  frame:Hide()
  return row
end

local function build()
  panel = CreateFrame("Frame", "GuildedCrafterPanel", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
  panel:SetWidth(WIDTH)
  panel:SetHeight(HEADER_H + VISIBLE_ROWS * ROW_H + FOOTER_H)
  panel:SetFrameStrata("HIGH")
  panel:SetClampedToScreen(true)
  panel:EnableMouse(true)
  panel:SetMovable(true)
  panel:RegisterForDrag("LeftButton")
  panel:SetScript("OnDragStart", function(self) self:StartMoving() end)
  panel:SetScript("OnDragStop", function(self) self:StopMovingOrSizing(); panelMod.moved = true end)
  ns.skinned("frame", panel, "window")
  if panel.SetBackdrop and not rawget(panel, "guildedFrameSkin") then
    panel:SetBackdrop({ bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
      tile = true, tileSize = 32, edgeSize = 32, insets = { left = 11, right = 12, top = 12, bottom = 11 } })
  end
  -- The Guilded window's look (#1577): a solid dark back, the logo, a gold title and a thin gold rule.
  local back = panel:CreateTexture(nil, "BACKGROUND", nil, -7)
  back:SetPoint("TOPLEFT", panel, "TOPLEFT", 11, -12); back:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -12, 11)
  if back.SetColorTexture then back:SetColorTexture(0.04, 0.04, 0.05, 0.97) end
  local logo = panel:CreateTexture(nil, "ARTWORK")
  logo:SetWidth(20); logo:SetHeight(20); logo:SetPoint("TOPLEFT", panel, "TOPLEFT", 18, -16)
  logo:SetTexture("Interface\\AddOns\\Guilded\\Media\\GuildedLogo")
  local title = panel:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  title:SetPoint("TOPLEFT", panel, "TOPLEFT", 42, -20)
  title:SetText(L("Guild crafters"))
  local close = ns.skinned("closeButton", CreateFrame("Button", nil, panel, "UIPanelCloseButton"))
  close:SetPoint("TOPRIGHT", panel, "TOPRIGHT", -4, -4)
  close:SetScript("OnClick", function() panel:Hide() end)
  local rule = panel:CreateTexture(nil, "ARTWORK")
  rule:SetPoint("TOPLEFT", panel, "TOPLEFT", 18, -40); rule:SetPoint("TOPRIGHT", panel, "TOPRIGHT", -18, -40); rule:SetHeight(1)
  if rule.SetColorTexture then rule:SetColorTexture(0.85, 0.65, 0.2, 0.45) end

  -- The recipe: icon, name, profession and the count line.
  panelMod.icon = panel:CreateTexture(nil, "ARTWORK")
  panelMod.icon:SetWidth(36); panelMod.icon:SetHeight(36)
  panelMod.icon:SetPoint("TOPLEFT", panel, "TOPLEFT", 20, -48)
  if panelMod.icon.SetTexCoord then panelMod.icon:SetTexCoord(0.08, 0.92, 0.08, 0.92) end
  panelMod.heading = panel:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  panelMod.heading:SetPoint("TOPLEFT", panel, "TOPLEFT", 62, -48)
  panelMod.heading:SetWidth(WIDTH - 82); panelMod.heading:SetJustifyH("LEFT")
  panelMod.summary = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  panelMod.summary:SetPoint("TOPLEFT", panel, "TOPLEFT", 62, -68)
  panelMod.summary:SetWidth(WIDTH - 82); panelMod.summary:SetJustifyH("LEFT")
  -- Shown instead of the list when nobody is known.
  panelMod.empty = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  panelMod.empty:SetPoint("TOPLEFT", panel, "TOPLEFT", 24, -(HEADER_H + 8))
  panelMod.empty:SetWidth(WIDTH - 48); panelMod.empty:SetJustifyH("LEFT")

  panel:EnableMouseWheel(true)
  panel:SetScript("OnMouseWheel", function(_, delta) panelMod.scroll(delta) end)
  for i = 1, VISIBLE_ROWS do panelMod.rows[i] = makeRow(panel, i) end

  -- Footer: Online only, the "N-M of T" line, Request from anyone, the full Crafting page.
  panelMod.onlineButton = newButton(panel, "Online only", 100, function()
    panelMod.onlineOnly = not panelMod.onlineOnly; panelMod.offset = 0; panelMod.render()
  end)
  panelMod.onlineButton:SetPoint("BOTTOMLEFT", panel, "BOTTOMLEFT", 18, 16)
  tooltip(panelMod.onlineButton, { L("Online only"), L("Shows only guildmates online now (and you).") })
  -- "1-8 of 14 (scroll)" in the header's right corner: the footer has no room for it (seen in game).
  panelMod.position = panel:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  panelMod.position:SetPoint("TOPRIGHT", panel, "TOPRIGHT", -22, -84)
  panelMod.position:SetJustifyH("RIGHT")
  panelMod.pageButton = newButton(panel, "Guilded crafting", 120, function()
    if ns.openToolsPage then pcall(ns.openToolsPage, "Crafting") end
  end)
  panelMod.pageButton:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", -18, 16)
  tooltip(panelMod.pageButton, { L("Guilded crafting"), L("Every recipe the guild shared, your requests and the ones you can craft.") })
  panelMod.anyoneButton = newButton(panel, "Request from anyone", 140, function() panelMod.request(nil) end)
  panelMod.anyoneButton:SetPoint("RIGHT", panelMod.pageButton, "LEFT", -4, 0)
  tooltip(panelMod.anyoneButton, { L("Request from anyone"), L("Posts a craft request for this recipe that any crafter can claim.") })

  -- Follows the recipe clicked in the profession window while open (a light check four times a second).
  local elapsed, full = 0, 0
  panel:SetScript("OnUpdate", function(_, dt)
    elapsed, full = elapsed + (dt or 0), full + (dt or 0)
    if elapsed < 0.25 then return end
    elapsed = 0
    local tools = ns.clientTools
    local query = tools and tools.selectedRecipe and tools.selectedRecipe(panelMod.kind) or nil
    if query ~= nil and query ~= panelMod.query then panelMod.refresh(query); full = 0
    elseif full > 5 then panelMod.refresh(panelMod.query); full = 0 end   -- online states and new shares
  end)
  panel:Hide()
  return panel
end

function panelMod.scroll(delta)
  local rows = panelMod.shown or {}
  local maxOffset = math.max(0, #rows - VISIBLE_ROWS)
  panelMod.offset = math.max(0, math.min(maxOffset, (panelMod.offset or 0) - (delta or 0)))
  panelMod.render()
end

function panelMod.render()
  if not panel then return end
  local data = panelMod.data or { mode = "empty", crafters = {} }
  local profLabel = professionLabel(data.profession)
  -- Heading: the recipe (or the profession) and its icon.
  local icon = ns.craftOrders and ns.craftOrders.recipeIcon and ns.craftOrders.recipeIcon(data.mode == "recipe" and data.key or nil, data.profession)
  if panelMod.icon.SetTexture then panelMod.icon:SetTexture(icon or "Interface\\Icons\\INV_Misc_QuestionMark") end
  if data.mode == "recipe" then
    panelMod.heading:SetText(GOLD .. tostring(data.name or "?") .. "|r")
  else
    panelMod.heading:SetText(GOLD .. (profLabel and string.format(L("%s crafters"), profLabel) or L("Guild crafters")) .. "|r")
  end
  local summary
  if data.mode == "empty" then summary = ""
  else
    summary = string.format(L("%d guildmates can craft it, %d online now."), data.others or 0, data.online or 0)
    if data.mode == "profession" then
      summary = string.format(L("%d guildmates shared %s, %d online now."), data.others or 0, profLabel or "?", data.online or 0)
      if data.unknownRecipe then summary = summary .. "\n" .. GREY .. L("Nobody is known for this recipe yet: one of them may still know it.") .. "|r" end
    end
  end
  panelMod.summary:SetText(summary)

  local rows = panelMod.visible(data, panelMod.onlineOnly)
  panelMod.shown = rows
  local offset = math.max(0, math.min(panelMod.offset or 0, math.max(0, #rows - VISIBLE_ROWS)))
  panelMod.offset = offset
  for i, widgets in ipairs(panelMod.rows) do
    local row = rows[offset + i]
    widgets.frame.row = row
    if row then
      local skill = panelMod.skillText(row)
      -- The skill leads the second line, so a long zone is what gets cut, never the skill (seen in game 11 Dec 2026).
      widgets.name:SetText(classColour(row.class) .. tostring(row.shown) .. "|r" .. (row.me and (GREY .. " (" .. L("you") .. ")|r") or ""))
      widgets.status:SetText((skill and (skill .. GREY .. "  -  |r") or "") .. panelMod.statusText(row, true))
      local other = not row.me
      if other then widgets.whisper:Show(); widgets.invite:Show() else widgets.whisper:Hide(); widgets.invite:Hide() end
      if widgets.invite.setInvite then widgets.invite.setInvite(row.name) end
      if other and data.mode == "recipe" then widgets.request:Show() else widgets.request:Hide() end
      if widgets.whisper.SetEnabled then widgets.whisper:SetEnabled(row.online and true or false) end
      if widgets.invite.SetEnabled then widgets.invite:SetEnabled(row.online and true or false) end
      widgets.frame:Show()
    else
      widgets.frame:Hide()
    end
  end
  if #rows == 0 then
    local text
    if data.mode == "empty" then
      text = L("Nobody in the guild is known for this yet. Guildmates show up here once they open that profession with Guilded installed (or press Share my recipes).")
    else
      text = L("Nobody is online right now. Turn off Online only to see everyone.")
    end
    panelMod.empty:SetText(text); panelMod.empty:Show()
  else
    panelMod.empty:Hide()
  end
  if #rows > VISIBLE_ROWS then
    panelMod.position:SetText(string.format(L("%d-%d of %d (scroll)"), offset + 1, math.min(#rows, offset + VISIBLE_ROWS), #rows))
  else panelMod.position:SetText("") end
  panelMod.onlineButton:SetText(panelMod.onlineOnly and L("Show everyone") or L("Online only"))
  if data.mode == "recipe" and ns.craftOrders and ns.craftOrders.openRequest then panelMod.anyoneButton:Show() else panelMod.anyoneButton:Hide() end
end

-- Reads the guild's data again for this query and draws it. A new recipe starts at the top of the list.
function panelMod.refresh(query)
  if query ~= panelMod.query then panelMod.offset = 0 end
  panelMod.query = query
  local ok, data = pcall(panelMod.build, query, panelMod.currentProfession(panelMod.kind))
  panelMod.data = ok and data or { mode = "empty", crafters = {} }
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "crafter panel: " .. tostring(data)) end
  panelMod.render()
end

-- The button's click: opens (or closes) the panel beside the profession window, on its selected recipe.
function panelMod.toggle(kind, parent, query)
  if not panel then build() end
  if panel:IsShown() and panelMod.parent == parent then panel:Hide(); return false end
  panelMod.kind, panelMod.parent = kind, parent
  -- Closing the profession window closes the panel (a hook: the game's own handler still runs first, nothing is replaced).
  panelMod.hooked = panelMod.hooked or {}
  if parent and parent.HookScript and not panelMod.hooked[parent] then
    panelMod.hooked[parent] = true
    pcall(parent.HookScript, parent, "OnHide", function() if panel and panelMod.parent == parent then panel:Hide() end end)
  end
  if GuildRoster then pcall(GuildRoster) elseif C_GuildInfo and C_GuildInfo.GuildRoster then pcall(C_GuildInfo.GuildRoster) end
  if parent and not panelMod.moved then
    panel:ClearAllPoints()
    -- Right of the window, past its side tabs (the profession icons sit on its right edge).
    local right, top = 0, 0
    if ns.clientTools and ns.clientTools.visibleInsets then
      local _, r, t = ns.clientTools.visibleInsets(parent)
      right, top = r or 0, t or 0
    end
    panel:SetPoint("TOPLEFT", parent, "TOPRIGHT", -right + 46, -top)
  end
  panelMod.refresh(query)
  panel:Show()
  return true
end

function panelMod.hide() if panel then panel:Hide() end end
function panelMod.isShown() return panel ~= nil and panel:IsShown() == true end
function panelMod.frame() return panel end
