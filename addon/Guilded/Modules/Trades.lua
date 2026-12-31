-- Items still to hand over: a small window with a Trade button per item (/guilded trades).
--
-- An item is owed when loot went to somebody else than the player who carries it (Loot.lua keeps the list, with the hours the game
-- leaves to trade a drop). One press opens the trade with the winner and puts the item in. Pressing the game's own Trade button
-- stays with the player: an addon cannot do it, and nobody should give an item away without looking.
--
-- The officer who awards an item knows who holds it, but nobody else's addon does. Three private messages close that gap:
--   OWED|<dropped at>|<winner>|<item link>     officer -> holder: you carry this and it goes to them
--   WAIT|<dropped at>|<holder>|<item link>     officer -> winner: they carry what you won
--   DONE|<dropped at>|<winner>|<item link>     holder or winner -> officer: handed over
-- OWED and WAIT count only from an officer of the guild in the same group; they only ever fill this list.
-- When neither of the two has this addon, no addon sees their trade: the officer takes the line off with its Done button.
--
-- Works the same in every game version Guilded runs on: InitiateTrade, PickupContainerItem and ClickTradeButton are open to addons.
local _, ns = ...
ns = ns or {}
local M = {}
ns.trades = M

local PREFIX = "GuildedTrade"
local SLOTS = 6                 -- the game's trade window holds six items to give
local PLACE_DELAY = 0.3         -- the trade window needs a moment before it takes an item
local OPEN_WAIT = 20            -- a press counts for a trade that opens within this time
local WIDTH, ROW, MAX_ROWS = 640, 26, 8

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) ns.message(text) end
local function secret(value) return ns.isSecret ~= nil and ns.isSecret(value) end
local function me() return ns.playerName() end
local function same(a, b) return a ~= nil and b ~= nil and (a == b or ns.util.sameCharacter(a, b)) end
local function clock() return GetTime and GetTime() or time() end
local function nameOf(link) return string.match(link or "", "%[(.-)%]") or link or "?" end
local function idOf(link) return tonumber(string.match(link or "", "item:(%d+)")) end
local function shown(name) return ns.displayName and ns.displayName(name) or name end

-- ---------------------------------------------------------------------
-- The bags
-- ---------------------------------------------------------------------
local function bagCall(name, ...)
  local fn = C_Container and C_Container[name] or _G[name]
  if type(fn) ~= "function" then return nil end
  local ok, value = pcall(fn, ...)
  if ok and not secret(value) then return value end
  return nil
end
-- Bag and slot of the item: the very same link first, then the same item. `used` skips slots already on their way into the trade.
function M.find(link, used)
  local id, bagFound, slotFound = idOf(link), nil, nil
  for bag = 0, 4 do
    for slot = 1, tonumber(bagCall("GetContainerNumSlots", bag)) or 0 do
      if not (used and used[bag .. ":" .. slot]) then
        local there = bagCall("GetContainerItemLink", bag, slot)
        if type(there) == "string" then
          if there == link then return bag, slot end
          if not bagFound and ((id and idOf(there) == id) or (not id and nameOf(there) == nameOf(link))) then bagFound, slotFound = bag, slot end
        end
      end
    end
  end
  return bagFound, slotFound
end
function M.carrying(link) return M.find(link) ~= nil end

-- ---------------------------------------------------------------------
-- The list
-- ---------------------------------------------------------------------
-- Open trades, the player's own first, then the one with the least time left. { trade, mine, left }
function M.list()
  local out = {}
  for _, trade in ipairs(ns.loot and ns.loot.openTrades and ns.loot.openTrades() or {}) do
    out[#out + 1] = { trade = trade, mine = same(trade.holder, me()), left = ns.loot.tradeLeft(trade) }
  end
  table.sort(out, function(a, b)
    if a.mine ~= b.mine then return a.mine end
    if a.left ~= b.left then return a.left < b.left end
    return nameOf(a.trade.link) < nameOf(b.trade.link)
  end)
  return out
end
local function owedTo(name)
  local out = {}
  for _, row in ipairs(M.list()) do if row.mine and same(row.trade.winner, name) then out[#out + 1] = row.trade end end
  return out
end

local function tell(kind, trade, target)
  local head = string.format("%s|%d|%s|", kind, tonumber(trade.at) or 0, kind == "WAIT" and trade.holder or trade.winner)
  local item = trade.link
  if #head + #item > 250 then item = "[" .. nameOf(item) .. "]" end
  ns.comm.send(PREFIX, head .. item, "WHISPER", ns.util.address(target), nil, "retry-lockdown")
end

-- Called by Loot.lua when an award leaves an item with somebody else than the winner.
function M.owed(trade)
  if same(trade.holder, me()) then M.popup()
  else
    tell("OWED", trade, trade.holder)
    if not same(trade.winner, me()) then tell("WAIT", trade, trade.winner) end
  end
  M.refresh()
end

-- ---------------------------------------------------------------------
-- One press: open the trade, put the item in
-- ---------------------------------------------------------------------
local pressed            -- { name, at }: the winner a press asked to trade with
local session            -- the open trade: { name, links = { [slot] = link }, got = { [slot] = link } } (given and received)
local lastSession        -- the one that just closed (the game says "Trade complete" around the same moment)

local function unitOf(name)
  local units = {}
  if IsInRaid and IsInRaid() then for i = 1, (GetNumGroupMembers and GetNumGroupMembers() or 0) do units[i] = "raid" .. i end
  else for i = 1, 4 do units[i] = "party" .. i end end
  units[#units + 1] = "target"
  for _, unit in ipairs(units) do
    local ok, key = pcall(ns.util.unitKey, unit)
    if ok and key and not secret(key) and same(ns.normalizeName(key), name) then return unit end
  end
  return nil
end

-- Puts everything owed to the other player into the open trade window.
local function place()
  if not session then return 0 end
  local used, slot, count = {}, 1, 0
  local inTrade = {}
  for _, link in pairs(session.links) do inTrade[#inTrade + 1] = nameOf(link) end
  for _, trade in ipairs(owedTo(session.name)) do
    local already = false
    for i, name in ipairs(inTrade) do if name == nameOf(trade.link) then table.remove(inTrade, i); already = true; break end end
    if not already then
      while session.links[slot] do slot = slot + 1 end
      local bag, from = M.find(trade.link, used)
      if slot > SLOTS then break end
      if bag then
        used[bag .. ":" .. from] = true
        ns.guardedCall = { name = "ClickTradeButton (trade owed)" }
        pcall(function()
          if ClearCursor then ClearCursor() end
          local pick = C_Container and C_Container.PickupContainerItem or PickupContainerItem
          pick(bag, from)
          ClickTradeButton(slot)
          -- Anything the trade refused goes back to the bag, not into the next click.
          if ClearCursor then ClearCursor() end
        end)
        ns.guardedCall = nil
        slot, count = slot + 1, count + 1
      else
        say(string.format(L("%s is not in your bags."), trade.link))
      end
    end
  end
  return count
end
M.place = place

function M.start(trade)
  if not trade or trade.done then return false end
  if session and same(session.name, trade.winner) then return place() > 0 end
  if not M.find(trade.link) then say(string.format(L("%s is not in your bags."), trade.link)) return false end
  local unit = unitOf(trade.winner)
  if not unit then say(string.format(L("%s is not in your group. Target them and press Trade again."), shown(trade.winner))) return false end
  local near = true
  if CheckInteractDistance and not (InCombatLockdown and InCombatLockdown()) then
    local ok, close = pcall(CheckInteractDistance, unit, 2)
    if ok and close == false then near = false end
  end
  if not near then say(string.format(L("Walk up to %s, then press Trade again."), shown(trade.winner))) return false end
  pressed = { name = trade.winner, at = clock() }
  ns.guardedCall = { name = "InitiateTrade (trade owed)" }
  pcall(InitiateTrade, unit)
  ns.guardedCall = nil
  return true
end

-- Off the list, here and with the officer who gave the item away.
local function clear(trade)
  trade.done = true
  if trade.from then tell("DONE", trade, trade.from) end
end

local function complete(done)
  for _, link in pairs(done.links) do
    for _, trade in ipairs(owedTo(done.name)) do
      if nameOf(trade.link) == nameOf(link) then
        clear(trade)
        say(string.format(L("Handed over: %s to %s."), trade.link, shown(trade.winner)))
        break
      end
    end
  end
  -- What this player won and has now been given.
  for _, link in pairs(done.got) do
    for _, trade in ipairs(ns.loot.openTrades()) do
      if same(trade.winner, me()) and same(trade.holder, done.name) and nameOf(trade.link) == nameOf(link) then clear(trade); break end
    end
  end
  if ns.onLootChange then pcall(ns.onLootChange) end
  M.refresh()
end

-- ---------------------------------------------------------------------
-- The window
-- ---------------------------------------------------------------------
local window
local function leftText(seconds) return string.format("%d:%02d", math.floor(seconds / 3600), math.floor(seconds / 60) % 60) end

local function buildRow(index)
  local row = CreateFrame("Frame", nil, window)
  row:SetSize(WIDTH - 40, ROW)
  row:SetPoint("TOPLEFT", window, "TOPLEFT", 20, -62 - (index - 1) * ROW)
  local function text(font, x, width, justify)
    local label = row:CreateFontString(nil, "OVERLAY", font)
    label:SetPoint("TOPLEFT", row, "TOPLEFT", x, -6); label:SetWidth(width); label:SetJustifyH(justify or "LEFT")
    if label.SetWordWrap then label:SetWordWrap(false) end
    return label
  end
  row.item = text("GameFontHighlightSmall", 0, 176)
  row.who = text("GameFontHighlightSmall", 182, 118)
  row.left = text("GameFontDisableSmall", 302, 32, "RIGHT")
  row.holder = text("GameFontDisableSmall", 342, WIDTH - 40 - 342 - 94)
  row.button = ns.skinned("button", CreateFrame("Button", nil, row, "UIPanelButtonTemplate"))
  row.button:SetSize(88, 20); row.button:SetPoint("RIGHT", row, "RIGHT", 0, 0)
  row.button:SetScript("OnClick", function()
    if not row.trade then return end
    if same(row.trade.holder, me()) then M.start(row.trade) return end
    clear(row.trade)
    if ns.onLootChange then pcall(ns.onLootChange) end
    M.refresh()
  end)
  return row
end

local function build()
  window = CreateFrame("Frame", "GuildedTradesWindow", UIParent, "BasicFrameTemplateWithInset")
  ns.skinned("frame", window, "dialog", { strip = true })
  window:SetSize(WIDTH, 160); window:SetPoint("CENTER", UIParent, "CENTER", 0, 120)
  window:SetMovable(true); window:EnableMouse(true); window:SetClampedToScreen(true)
  if window.SetFrameStrata then window:SetFrameStrata("DIALOG") end
  if window.SetToplevel then window:SetToplevel(true) end
  window:RegisterForDrag("LeftButton")
  window:SetScript("OnDragStart", function(self) self:StartMoving() end)
  window:SetScript("OnDragStop", function(self) self:StopMovingOrSizing() end)
  if window.TitleText then window.TitleText:SetText(L("Items to hand over")) end
  if UISpecialFrames then table.insert(UISpecialFrames, "GuildedTradesWindow") end
  window.head = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  window.head:SetPoint("TOPLEFT", window, "TOPLEFT", 20, -36); window.head:SetWidth(WIDTH - 40); window.head:SetJustifyH("LEFT")
  window.note = window:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  window.note:SetWidth(WIDTH - 40); window.note:SetJustifyH("LEFT")
  window.rows = {}
end

local function draw()
  local list = M.list()
  local mine = 0
  for _, row in ipairs(list) do if row.mine then mine = mine + 1 end end
  window.head:SetText(#list == 0 and L("Nothing to hand over.") or mine > 0 and L("You carry these. Stand next to the winner and press Trade.") or L("Others carry these. Press Done once an item is handed over."))
  local count = math.min(MAX_ROWS, #list)
  for i = 1, math.max(#window.rows, count) do
    local entry = i <= count and list[i] or nil
    if entry and not window.rows[i] then window.rows[i] = buildRow(i) end
    local row = window.rows[i]
    row.trade = entry and entry.trade or nil
    if entry then
      row.item:SetText(entry.trade.link); row.who:SetText(shown(entry.trade.winner)); row.left:SetText(leftText(entry.left))
      if entry.mine then
        row.button:SetText(L(session and same(session.name, entry.trade.winner) and "Put it in" or "Trade")); row.holder:SetText("")
      else
        row.button:SetText(L("Done")); row.holder:SetText(string.format(L("held by %s"), shown(entry.trade.holder)))
      end
      row:Show()
    else row:Hide() end
  end
  local y = -62 - count * ROW - 6
  local more = #list > count and string.format(L("... and %d more."), #list - count) .. "\n" or ""
  local note = more .. (mine > 0 and L("The item goes into the trade for you. You check it and accept, as always.") or "")
  window.note:SetText(note)
  window.note:ClearAllPoints(); window.note:SetPoint("TOPLEFT", window, "TOPLEFT", 20, y)
  local height = window.note.GetStringHeight and window.note:GetStringHeight()
  window:SetHeight(math.floor(-y + (note ~= "" and math.max(12, type(height) == "number" and height or 12) or 0) + 20))
end

function M.isShown() return window ~= nil and window:IsShown() == true end
function M.refresh()
  if not M.isShown() then return end
  if #M.list() == 0 then window:Hide() else draw() end
end
function M.open()
  local function show()
    if not window then build() end
    draw()
    window:Show()
  end
  if ns.util.afterCombat then ns.util.afterCombat("trades.open", show) else show() end
end
-- By itself only when this player carries something for somebody else, and never over a fight.
function M.popup() if #M.list() > 0 then M.open() end end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["trades"] = function() M.open() end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded trades - items you still have to hand to their winner, with a Trade button each")

-- ---------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------
local function receive(text, address)
  local kind, at, winner, link = string.match(text, "^(%u+)|(%d+)|([^|]+)|(.+)$")
  at = tonumber(at)
  if not at or not (ns.loot and ns.loot.addTrade) then return end
  winner = ns.normalizeName(winner)
  local sender = ns.normalizeName(address)
  if not winner or not sender or #nameOf(link) > 100 then return end
  if kind == "OWED" then
    if not (ns.isOfficerName(sender) and ns.util.inMyGroup(address)) or same(winner, me()) then return end
    if ns.loot.addTrade({ link = link, holder = me(), winner = winner, at = at, from = sender }) then
      say(string.format(L("%s gave %s to %s. You carry it: press Trade in the window when you stand next to them."), shown(sender), link, shown(winner)))
      M.popup()
    end
  elseif kind == "WAIT" then
    local holder = winner
    if not (ns.isOfficerName(sender) and ns.util.inMyGroup(address)) or same(holder, me()) then return end
    if ns.loot.addTrade({ link = link, holder = holder, winner = me(), at = at, from = sender }) then
      say(string.format(L("You won %s. %s carries it and will trade it to you."), link, shown(holder)))
      M.refresh()
    end
  elseif kind == "DONE" then
    for _, trade in ipairs(ns.loot.openTrades()) do
      if (same(trade.holder, sender) or same(trade.winner, sender)) and same(trade.winner, winner) and nameOf(trade.link) == nameOf(link) and trade.at == at then trade.done = true; break end
    end
    if ns.onLootChange then pcall(ns.onLootChange) end
    M.refresh()
  end
end

local function onEvent(event, ...)
  if event == "PLAYER_LOGIN" then ns.comm.register(PREFIX)
  elseif event == "CHAT_MSG_ADDON" then
    local prefix, text, channel, sender = ...
    if channel ~= "WHISPER" or not ns.comm.accept(prefix, text, channel, sender, PREFIX) then return end
    if secret(prefix) or secret(text) or secret(sender) then return end
    receive(text, sender)
  elseif event == "TRADE_SHOW" then
    local ok, key = pcall(ns.util.unitKey, "NPC") -- the game's word for whoever is across the trade window
    local name = ok and key and not secret(key) and ns.normalizeName(key) or nil
    local mine = pressed and clock() - pressed.at <= OPEN_WAIT and (name == nil or same(name, pressed.name)) and pressed or nil
    pressed = nil
    name = name or mine and mine.name
    session = name and { name = name, links = {}, got = {} } or nil
    M.refresh()
    -- Only a trade this window opened is filled by itself; for any other the button says "Put it in".
    if mine and session then
      local current = session
      if C_Timer and C_Timer.After then C_Timer.After(PLACE_DELAY, function() if session == current then place() end end) else place() end
    end
  elseif event == "TRADE_PLAYER_ITEM_CHANGED" then
    local slot = tonumber((...))
    if session and slot and slot <= SLOTS then
      local ok, link = pcall(GetTradePlayerItemLink, slot)
      session.links[slot] = ok and not secret(link) and link or nil
    end
  elseif event == "TRADE_TARGET_ITEM_CHANGED" then
    local slot = tonumber((...))
    if session and slot and slot <= SLOTS then
      local ok, link = pcall(GetTradeTargetItemLink, slot)
      session.got[slot] = ok and not secret(link) and link or nil
    end
  elseif event == "TRADE_CLOSED" then
    if session then lastSession = { name = session.name, links = session.links, got = session.got, at = clock() } end
    session = nil
    M.refresh()
  elseif event == "UI_INFO_MESSAGE" then
    local first, second = ...
    local text = second or first
    if secret(text) or type(ERR_TRADE_COMPLETE) ~= "string" or text ~= ERR_TRADE_COMPLETE then return end
    local done = session or (lastSession and clock() - lastSession.at <= 3 and lastSession) or nil
    lastSession = nil
    if done then complete(done); done.links, done.got = {}, {} end
  end
end

local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "CHAT_MSG_ADDON", "TRADE_SHOW", "TRADE_CLOSED", "TRADE_PLAYER_ITEM_CHANGED", "TRADE_TARGET_ITEM_CHANGED", "UI_INFO_MESSAGE" }) do pcall(frame.RegisterEvent, frame, event) end
frame:SetScript("OnEvent", function(_, event, ...)
  local ok, err = pcall(onEvent, event, ...)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded trades: " .. tostring(err)) end
end)
