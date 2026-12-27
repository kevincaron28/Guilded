-- Guilded in the game's own windows (5 December 2026 polish): side tabs docked under the game's own side tabs (guild
-- window, Social window), "Guilded:" lines in the right-click menu of a player, and a gear check line on the character
-- window. Every piece is a frame of Guilded's own, made and moved out of combat only, and hidden cleanly when the game's
-- window is missing. Nothing here replaces a Blizzard handler, writes a Blizzard table or touches UnitPopup (that taints):
-- the menus use the modern Menu.ModifyMenu only when the client has it.
--
--   ns.nativeUI.sideTab(host, opts)    a side tab (the game's template when given, else the spellbook-style tab)
--   ns.nativeUI.dock(tab, host, opts)  puts it directly under the host's last native side tab, same size and spacing
local addonName, ns = ...
ns = ns or {}

local native = {}
ns.nativeUI = native

local ICON = "Interface\\AddOns\\Guilded\\Media\\GuildedLogo"
native.ICON = ICON

local function L(text) return ns.L and ns.L(text) or text end
local function secret(value) return ns.isSecret and ns.isSecret(value) or false end
local function num(value) if type(value) == "number" and not secret(value) then return value end end
-- A method call that never errors (frames of other clients, mocked frames): its first values, or nil.
local function call(object, method, ...)
  if type(object) ~= "table" then return nil end
  local fn = object[method]
  if type(fn) ~= "function" then return nil end
  local ok, a, b, c, d, e = pcall(fn, object, ...)
  if ok then return a, b, c, d, e end
end

-- In combat (or when the answer is hidden): never make, move or show anything in the game's windows.
local function inCombat()
  if type(InCombatLockdown) ~= "function" then return false end
  local ok, value = pcall(InCombatLockdown)
  if not ok or secret(value) then return true end
  return value and true or false
end
native.inCombat = inCombat

local function moduleOn(key) return not ns.moduleActive or ns.moduleActive(key) end
local function after(seconds, fn) if C_Timer and C_Timer.After then C_Timer.After(seconds, fn) end end

-- ---------------------------------------------------------------------
-- Side tabs
-- ---------------------------------------------------------------------

local function rect(frame)
  local left, right = num(call(frame, "GetLeft")), num(call(frame, "GetRight"))
  local top, bottom = num(call(frame, "GetTop")), num(call(frame, "GetBottom"))
  if left and right and top and bottom then return left, right, top, bottom end
end

-- The game's own side tabs of a window, top to bottom: the named ones, then any child (or grandchild) that sits on the
-- window's right edge with a tab's size. Without positions yet (the window was never shown) only trusted names count.
function native.sideTabs(host, names, trustNames)
  local list, seen = {}, {}
  local _, hostRight = rect(host)
  -- A shown host: only frames really on screen count (a hidden dialog's checkbox still says IsShown, 5 December 2026).
  local hostVisible = call(host, "IsVisible") == true
  local function consider(frame, named)
    if type(frame) ~= "table" or frame == host or seen[frame] or rawget(frame, "guildedTab") then return end
    if call(frame, hostVisible and "IsVisible" or "IsShown") ~= true then return end
    local left, right, top, bottom = rect(frame)
    if left and hostRight then
      local width, height = right - left, top - bottom
      if left < hostRight - 8 or width < 16 or width > 72 or height < 16 or height > 72 then return end
    elseif not (named and trustNames) then
      return
    end
    seen[frame] = true
    list[#list + 1] = { frame = frame, top = top, bottom = bottom, width = left and (right - left), height = top and (top - bottom) }
  end
  for _, name in ipairs(names or {}) do
    local frame = rawget(host, name)
    if type(frame) ~= "table" then frame = _G[name] end
    consider(frame, true)
  end
  -- Trusted names found: those are the tabs, nothing else on the edge is scanned.
  if hostRight and not (trustNames and #list > 0) then
    local ok, children = pcall(function() return { host:GetChildren() } end)
    for _, child in ipairs(ok and children or {}) do
      consider(child, false)
      local okInner, inner = pcall(function() return { child:GetChildren() } end)
      if okInner and type(child) == "table" and child ~= host then for _, grandchild in ipairs(inner) do consider(grandchild, false) end end
    end
  end
  local positioned = true
  for _, entry in ipairs(list) do if not entry.top then positioned = false end end
  if positioned then table.sort(list, function(a, b) return a.top > b.top end) end
  return list
end

-- The last native side tab, the gap between two tabs and the tab size (nil when the window has none).
function native.lastSideTab(host, names, trustNames)
  local list = native.sideTabs(host, names, trustNames)
  local last = list[#list]
  if not last then return nil end
  local spacing
  local previous = list[#list - 1]
  if previous and previous.bottom and last.top then spacing = previous.bottom - last.top end
  if not spacing then
    -- Not laid out yet: the gap the game's own anchor asks for ("TOP" of this tab to "BOTTOM" of the one above).
    local point, relative, relativePoint, _, y = call(last.frame, "GetPoint", 1)
    local anchoredToTab = false
    for _, entry in ipairs(list) do if entry.frame == relative then anchoredToTab = true end end
    if anchoredToTab and type(point) == "string" and point:find("TOP") and type(relativePoint) == "string" and relativePoint:find("BOTTOM") and num(y) then
      spacing = -y
    end
  end
  if spacing and (spacing < 0 or spacing > 48) then spacing = nil end
  return last.frame, spacing, last.width, last.height
end

local function resize(tab, width, height)
  call(tab, "SetSize", width, height)
  -- The emblem is round and fills its square: drawn inset so it reads the size of the game's tab icons.
  local icon = rawget(tab, "guildedIcon")
  if icon then
    local inset = math.floor(math.min(width, height) * 3 / 32 + 0.5)
    call(icon, "ClearAllPoints")
    call(icon, "SetPoint", "TOPLEFT", tab, "TOPLEFT", inset, -inset)
    call(icon, "SetPoint", "BOTTOMRIGHT", tab, "BOTTOMRIGHT", -inset, inset)
  end
  local border = rawget(tab, "guildedBorder")
  if border then
    call(border, "SetSize", width * 2, height * 2)
    call(border, "ClearAllPoints")
    call(border, "SetPoint", "TOPLEFT", tab, "TOPLEFT", -math.floor(width * 3 / 32 + 0.5), math.floor(height * 11 / 32 + 0.5))
  end
end

-- Puts the tab directly under the host's last native side tab, with the same size and the same gap. Returns true when it
-- found one; otherwise opts.fallback places it. Out of combat only.
function native.dock(tab, host, opts)
  opts = opts or {}
  if type(tab) ~= "table" or type(host) ~= "table" or inCombat() then return false end
  local last, spacing, width, height = native.lastSideTab(host, opts.names, opts.trustNames)
  call(tab, "ClearAllPoints")
  if last then
    if width and height then resize(tab, width, height) end
    call(tab, "SetPoint", "TOP", last, "BOTTOM", 0, -(spacing or opts.spacing or 8))
    tab.dockedTo = last
    return true
  end
  tab.dockedTo = nil
  if opts.fallback then opts.fallback(tab) end
  return false
end

-- A side tab: the game's own template when given (Communities), else a frame of Guilded's own drawn like the game's
-- spellbook-style side tabs (icon, border, highlight and checked glow). Clicking runs opts.onClick out of combat.
function native.sideTab(host, opts)
  local tab
  if opts.template then
    local ok, frame = pcall(CreateFrame, "CheckButton", nil, host, opts.template)
    if ok and type(frame) == "table" then tab = frame end
  end
  local templated = tab ~= nil and type(rawget(tab, "Icon")) == "table"
  if not tab then tab = CreateFrame("CheckButton", nil, host) end
  tab.guildedTab = true
  call(tab, "SetSize", 32, 32)
  -- Above the window's own art and borders, which would otherwise cover it.
  call(tab, "SetFrameStrata", call(host, "GetFrameStrata") or "MEDIUM")
  local level = num(call(host, "GetFrameLevel"))
  if level then call(tab, "SetFrameLevel", level + 10) end
  if templated then
    -- The template draws the native border, highlight and checked glow: only the icon is ours.
    call(tab.Icon, "SetTexture", opts.icon or ICON)
  else
    call(tab, "SetNormalTexture", opts.icon or ICON)
    local icon = call(tab, "GetNormalTexture")
    if type(icon) == "table" and icon ~= tab then tab.guildedIcon = icon end
    local border = call(tab, "CreateTexture", nil, "BORDER")
    if type(border) == "table" and border ~= tab then
      call(border, "SetTexture", "Interface\\SpellBook\\SpellBook-SkillLineTab")
      tab.guildedBorder = border
    end
    call(tab, "SetHighlightTexture", "Interface\\Buttons\\ButtonHilight-Square", "ADD")
    call(tab, "SetCheckedTexture", "Interface\\Buttons\\CheckButtonHilight", "ADD")
    resize(tab, 32, 32)
  end
  tab:SetScript("OnClick", function(self)
    call(self, "SetChecked", false)
    if inCombat() then return end
    if opts.onClick then opts.onClick() end
  end)
  tab:SetScript("OnEnter", function(self)
    if not GameTooltip then return end
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    GameTooltip:AddLine(opts.title or "Guilded")
    if opts.text then GameTooltip:AddLine(L(opts.text), 1, 1, 1, true) end
    GameTooltip:Show()
  end)
  tab:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  return tab
end

-- Docks now, again whenever the host opens (the game shows or hides some of its tabs then), and once more a moment
-- later, when the game has laid the window out.
function native.keepDocked(tab, host, opts)
  local function place() if not inCombat() then pcall(native.dock, tab, host, opts) end end
  place()
  if host.HookScript then
    host:HookScript("OnShow", function()
      place()
      after(0, place)
    end)
  end
  return place
end

-- ---------------------------------------------------------------------
-- The Social window (O): a Guilded tab under Friends, Recent Allies, Friend Requests and Raid
-- ---------------------------------------------------------------------

-- The raid view of the Guilded window: Raid sign-up (open raids, your sign-ups, the next raid), else Open raids.
function native.openRaids()
  if inCombat() or not ns.openToolsPage then return false end
  ns.openToolsPage(moduleOn("raidsignup") and "Signups" or "Open raids")
  return true
end

local FRIENDS_TABS = { "FriendsTab", "RecentAlliesTab", "FriendRequestsTab", "RaidTab" }
function native.attachFriends()
  if native.friendsTab or inCombat() then return end
  -- WoW Forever's Social window (O) is SocialUIFrame, its side tabs unnamed children on the right edge; older clients
  -- have FriendsFrame.
  local host = _G.SocialUIFrame
  if type(host) ~= "table" then host = _G.FriendsFrame end
  if type(host) ~= "table" then return end
  native.friendsHost = host
  native.friendsTab = native.sideTab(host, {
    icon = ICON, title = "Guilded",
    text = "Raids: open raids, your sign-ups and the next raid with sign-up.",
    onClick = native.openRaids,
  })
  native.placeFriends = native.keepDocked(native.friendsTab, host, {
    names = FRIENDS_TABS, trustNames = false, spacing = 8,
    -- No side tabs found (an older Social window with bottom tabs): on the window's right edge, below its title.
    fallback = function(tab) call(tab, "SetPoint", "TOPLEFT", host, "TOPRIGHT", -2, -60) end,
  })
  call(native.friendsTab, "Show")
end

-- ---------------------------------------------------------------------
-- Right-click menus on players (Menu.ModifyMenu only)
-- ---------------------------------------------------------------------

native.MENU_TAGS = {
  "MENU_UNIT_PLAYER", "MENU_UNIT_PARTY", "MENU_UNIT_RAID_PLAYER", "MENU_UNIT_FRIEND", "MENU_UNIT_TARGET", "MENU_UNIT_FOCUS",
  "MENU_UNIT_GUILD", "MENU_UNIT_GUILD_OFFLINE", "MENU_UNIT_COMMUNITIES_GUILD_MEMBER", "MENU_UNIT_COMMUNITIES_MEMBER",
  "MENU_UNIT_CHAT_ROSTER", "MENU_UNIT_ENEMY_PLAYER",
}

-- The player a menu is about: the name the menu carries, else its unit's (players only). Nil for NPCs or hidden values.
function native.menuName(context)
  if type(context) ~= "table" then return nil end
  local unit = context.unit
  if type(unit) == "string" and UnitIsPlayer then
    local ok, isPlayer = pcall(UnitIsPlayer, unit)
    if ok and not secret(isPlayer) and isPlayer == false then return nil end
  end
  local util = ns.util
  local forever = util and util.isForever and util.isForever()
  -- The unit's own "First Last" (Forever's UnitName gives the surname as its second value).
  if type(unit) == "string" and util and util.unitKey then
    local ok, key = pcall(util.unitKey, unit)
    if ok and type(key) == "string" and not secret(key) and key:find(" ", 1, true) then return key end
  end
  -- (10.4.0) A hidden name is dropped before anything looks at it: even name == "" is an error on one. Seen on 26 December 2026 in
  -- Blackrock Spire: right after the group disbanded, the game hid the name of a former member still in the dungeon.
  local function shown(value) return type(value) == "string" and not secret(value) and value ~= "" and value or nil end
  local name = shown(context.name)
  if not name and type(unit) == "string" and UnitName then
    local ok, unitName = pcall(UnitName, unit)
    name = ok and shown(unitName) or nil
  end
  if not name then return nil end
  local server = context.server
  if type(server) ~= "string" or secret(server) then server = nil end
  if not server and not name:find(" ", 1, true) then
    local first, rest = name:match("^([^%-]+)%-(.+)$")
    if first then name, server = first, rest end
  end
  if forever then
    -- On WoW Forever the menu's "server" is the surname unless it is this realm's name.
    if server and server ~= "" and not name:find(" ", 1, true) and server:match("^%S+$") and not native.isRealm(server) then
      name = name .. " " .. server
    end
    return (util.characterKey and util.characterKey(name)) or name
  end
  if server and server ~= "" and not name:find("-", 1, true) then name = name .. "-" .. server end
  return name
end

local function squash(text) return (text or ""):gsub("[%s%-']", ""):lower() end
function native.isRealm(text)
  local realm = GetNormalizedRealmName and select(2, pcall(GetNormalizedRealmName)) or nil
  local shown = GetRealmName and select(2, pcall(GetRealmName)) or nil
  local wanted = squash(text)
  return wanted ~= "" and ((type(realm) == "string" and squash(realm) == wanted) or (type(shown) == "string" and squash(shown) == wanted))
end

local function keyOf(name) return ns.normalizeName and ns.normalizeName(name) or name end
local function shownName(key) return ns.displayName and ns.displayName(key) or key end

function native.isGuildmate(name)
  return ns.isGuildMember ~= nil and ns.isGuildMember(keyOf(name)) and true or false
end

-- Adds the Guilded lines to one menu. Nothing in combat, for NPCs, or when the menu cannot take buttons.
function native.addUnitMenu(root, context)
  if inCombat() or type(root) ~= "table" or type(root.CreateButton) ~= "function" then return false end
  local name = native.menuName(context)
  if not name then return false end
  if type(root.CreateDivider) == "function" then pcall(root.CreateDivider, root) end
  if type(root.CreateTitle) == "function" then pcall(root.CreateTitle, root, "Guilded") end
  root:CreateButton(L("Guilded: view character"), function() native.showCharacter(name) end)
  if native.isGuildmate(name) and moduleOn("duels") and ns.duels and ns.duels.headToHead then
    root:CreateButton(L("Guilded: duel record"), function() native.duelRecord(name) end)
  end
  return true
end

function native.attachMenus()
  if native.menusAdded then return end
  if type(Menu) ~= "table" or type(Menu.ModifyMenu) ~= "function" then return end
  native.menusAdded = true
  for _, tag in ipairs(native.MENU_TAGS) do
    pcall(Menu.ModifyMenu, tag, function(_, root, context)
      local ok, err = pcall(native.addUnitMenu, root, context)
      if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "unit menu: " .. tostring(err)) end
    end)
  end
end

-- Blizzard's WoW Forever armory page of a character ("First Last" or "First Last-Realm"): a link to copy, never opened.
function native.armoryUrl(name)
  if type(name) ~= "string" then return nil end
  local full = name:gsub("%-.*$", ""):gsub("^%s+", ""):gsub("%s+$", ""):gsub("%s+", " ")
  if full == "" then return nil end
  -- A first name alone: the one full name Guilded knows for it (the armory needs "first-last").
  if not full:find(" ", 1, true) and ns.util and ns.util.fullNameFor then full = ns.util.fullNameFor(full) or full end
  local slug = string.lower(full):gsub(" ", "-"):gsub("[^%w%-]", function(char) return string.format("%%%02X", string.byte(char)) end)
  local locale = (ns.language and ns.language() == "fr") and "fr-fr" or "en-us"
  return "https://worldofwarcraft.blizzard.com/" .. locale .. "/forever/us/armory/character/" .. slug
end

-- What Guilded knows of a character, one line each (the armory link is copied separately).
function native.characterLines(name)
  local key = keyOf(name)
  local lines = { "Guilded: " .. shownName(key) }
  if native.isGuildmate(name) then lines[#lines + 1] = L("Guildmate") end
  local score
  if ns.scores and ns.scores.scoreOf then
    local ok, value = pcall(ns.scores.scoreOf, key)
    if ok then score = num(value) end
  end
  lines[#lines + 1] = score and string.format(L("Season dungeon score: %d"), score) or L("No current season score received yet.")
  local record = native.recordWith(name)
  if record and record.wins + record.losses > 0 then
    lines[#lines + 1] = string.format(L("Your duels with %s: %d won, %d lost."), shownName(key), record.wins, record.losses)
  end
  return lines
end

function native.showCharacter(name)
  if inCombat() then return false end
  for _, line in ipairs(native.characterLines(name)) do ns.message(line) end
  local url = native.armoryUrl(name)
  if url and ns.showCopyText then ns.showCopyText(url, shownName(keyOf(name)) .. " - " .. L("Armory (select, Ctrl+C)")) end
  return true
end

function native.recordWith(name)
  if not (ns.duels and ns.duels.headToHead and ns.playerName) then return nil end
  local ok, record = pcall(ns.duels.headToHead, ns.playerName(), keyOf(name))
  if ok and type(record) == "table" then return record end
end

function native.duelRecord(name)
  local record = native.recordWith(name)
  local shown = shownName(keyOf(name))
  if not record or record.wins + record.losses == 0 then
    ns.message(string.format(L("No duel with %s saved yet."), shown))
  else
    ns.message(string.format(L("Your duels with %s: %d won, %d lost."), shown, record.wins, record.losses))
  end
end

-- ---------------------------------------------------------------------
-- Character window: one gear check line that opens My character
-- ---------------------------------------------------------------------

-- "Gear check: 1 thing to fix", from the last gear check of this character (the same count as Home).
function native.gearText()
  local db = ns.getDb and ns.getDb()
  local me = ns.playerName and ns.playerName()
  local snapshot = db and type(db.readiness) == "table" and me and db.readiness[me]
  if type(snapshot) ~= "table" then return L("Guilded gear check") end
  local problems = 0
  for _, finding in ipairs(snapshot.findings or {}) do if finding.severity ~= "INFO" then problems = problems + 1 end end
  if problems == 0 then return L("Gear check: nothing to fix") end
  if problems == 1 then return L("Gear check: 1 thing to fix") end
  return string.format(L("Gear check: %d things to fix"), problems)
end

function native.attachPaperDoll()
  if native.gearButton or inCombat() then return end
  local host = _G.PaperDollFrame
  if type(host) ~= "table" then return end
  local button = ns.skinned("button", CreateFrame("Button", nil, host, "UIPanelButtonTemplate"))
  native.gearButton = button
  call(button, "SetSize", 170, 20)
  -- Centred at the top of the character model (a model scene on WoW Forever), clear of the item slots on both sides, and
  -- drawn above the model, which would otherwise hide it.
  local model = _G.CharacterModelScene or _G.CharacterModelFrame
  if type(model) == "table" then call(button, "SetPoint", "TOP", model, "TOP", 0, -4)
  else call(button, "SetPoint", "TOP", host, "TOP", 0, -70) end
  call(button, "SetFrameStrata", "HIGH")
  local level = num(call(model, "GetFrameLevel")) or num(call(host, "GetFrameLevel")) or 0
  call(button, "SetFrameLevel", level + 10)
  local font = call(button, "GetFontString")
  if font then call(font, "SetFontObject", "GameFontNormalSmall") end
  local function update()
    call(button, "SetText", native.gearText())
    call(button, "Show")
  end
  native.updateGear = update
  button:SetScript("OnClick", function()
    if inCombat() or not ns.openToolsPage then return end
    ns.openToolsPage("Me")
  end)
  button:SetScript("OnEnter", function(self)
    if not GameTooltip then return end
    GameTooltip:SetOwner(self, "ANCHOR_BOTTOM")
    GameTooltip:AddLine("Guilded")
    GameTooltip:AddLine(L("Opens My character: your gear check and attunements."), 1, 1, 1, true)
    GameTooltip:Show()
  end)
  button:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  if host.HookScript then host:HookScript("OnShow", function() pcall(update) end) end
  update()
end

-- ---------------------------------------------------------------------
-- Events: each piece is made once its window exists, out of combat (load-on-demand windows arrive with ADDON_LOADED)
-- ---------------------------------------------------------------------

function native.attachAll()
  for _, step in ipairs({ native.attachFriends, native.attachMenus, native.attachPaperDoll }) do
    local ok, err = pcall(step)
    if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "native ui: " .. tostring(err)) end
  end
end

local events = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "ADDON_LOADED", "PLAYER_REGEN_ENABLED" }) do pcall(events.RegisterEvent, events, event) end
events:SetScript("OnEvent", function() native.attachAll() end)
