-- Mail: what waits in every character's mailbox and when it runs out, a log of the mail you send
-- (items sent to an alt count in its stock straight away), a warning before mail with items or
-- gold expires, and the banker: one click fills the Send Mail page with the items your groups send
-- to another character. You still press Send yourself.
local _, ns = ...
local L = ns.L
local DAY = 86400
local KEEP_SENT = 300
local WARN_DAYS = 3

local function number(v, lo) return not ns.secret(v) and type(v) == "number" and v >= (lo or 0) and v < math.huge end
local function text(v) if not ns.secret(v) and type(v) == "string" and v ~= "" then return v end end

local function store()
  local db = ns.db()
  if type(db.mail) ~= "table" then db.mail = {} end
  if type(db.mail.sent) ~= "table" then db.mail.sent = {} end
  if type(db.mail.to) ~= "table" then db.mail.to = {} end
  return db.mail
end
ns.mailStore = store

-- Your own characters on this realm and faction, by name (the mail box takes a name).
local function plainName(name)
  name = tostring(name or "")
  -- (0.6.2) "Lebowski-Holyroller" (the game's folder name, or typed that way) is a Forever first and last name, not
  -- Name-Realm, when one of your characters has it.
  if not name:find(" ", 1, true) and name:find("-", 1, true) and ns.myCharacters and ns.mailName then
    local spaced = ns.mailName(name):lower()
    for _, c in ipairs(ns.myCharacters()) do if c.name:lower() == spaced then return c.name end end
  end
  return ((name:match("^([^%-]+)") or ""):gsub("%s+$", ""))
end
function ns.myCharacters()
  local out, realm, faction = {}, ns.realmName(), ns.faction()
  for key, c in pairs(ns.db().chars) do
    if type(c) == "table" and (key == ns.charKey() or (c.realm == nil or c.realm == realm) and (c.faction == nil or c.faction == faction)) then
      local name = key:match("^(.-) %- ") or key
      if name ~= "" then out[#out + 1] = { key = key, name = name } end
    end
  end
  table.sort(out, function(a, b) return a.name < b.name end)
  return out
end
function ns.charByName(name)
  local wanted = plainName(name):lower()
  if wanted == "" then return nil end
  -- Forever names have a first and a last name; the mail box may take either the whole name or the
  -- first one, so a first name that only one of your characters has finds it too.
  local byFirst, count = nil, 0
  for _, c in ipairs(ns.myCharacters()) do
    if c.name:lower() == wanted then return c.key end
    if (c.name:match("^(%S+)") or ""):lower() == wanted then byFirst, count = c.key, count + 1 end
  end
  if count == 1 then return byFirst end
end

-- Who a sender is to you, for gold that arrives by mail: "own", "guild", "friend", "traded" (someone you mailed, sold to
-- or bought from), or nil for a stranger. A realm on both names must match; a name without one is this realm's.
local function sameName(a, b)
  a, b = text(a), text(b)
  if not a or not b then return false end
  if ns.mailName(a):lower() == ns.mailName(b):lower() then return true end -- Forever's last name, after a dash or a space
  local nameA, realmA = a:lower():match("^([^%-]+)%-?(.*)$")
  local nameB, realmB = b:lower():match("^([^%-]+)%-?(.*)$")
  if not nameA or not nameB or nameA:gsub("%s+$", "") ~= nameB:gsub("%s+$", "") then return false end
  return realmA == "" or realmB == "" or realmA:gsub("%s", "") == realmB:gsub("%s", "")
end
-- Answers are kept until the guild list changes: every mail asks, and a guild may have a thousand names.
local guildAnswer = {}
local function inGuild(sender)
  if guildAnswer[sender] ~= nil then return guildAnswer[sender] end
  if not (GetNumGuildMembers and GetGuildRosterInfo) then return false end
  local ok, n = pcall(GetNumGuildMembers)
  for i = 1, ok and number(n) and n or 0 do
    local read, name = pcall(GetGuildRosterInfo, i)
    if read and sameName(name, sender) then guildAnswer[sender] = true; return true end
  end
  guildAnswer[sender] = false
  return false
end
local function isFriend(sender)
  local list = C_FriendList
  if list and list.GetNumFriends and list.GetFriendInfoByIndex then
    local ok, n = pcall(list.GetNumFriends)
    for i = 1, ok and number(n) and n or 0 do
      local read, info = pcall(list.GetFriendInfoByIndex, i)
      if read and type(info) == "table" and sameName(info.name, sender) then return true end
    end
  end
  return false
end
function ns.senderIs(sender)
  if not text(sender) then return nil end
  if ns.charByName(sender) then return "own" end
  for key in pairs(ns.db().chars) do if sameName(key:match("^(.-) %- ") or key, sender) then return "own" end end
  if inGuild(sender) then return "guild" end
  if isFriend(sender) then return "friend" end
  for _, sent in ipairs(store().sent) do if type(sent) == "table" and sameName(sent.to, sender) then return "traded" end end
  local ledger = ns.db().ledger
  for _, kind in ipairs({ "sales", "buys" }) do
    for _, row in ipairs(ledger[kind] or {}) do
      if type(row) == "table" and row.s ~= "Vendor" and sameName(row.o, sender) then return "traded" end
    end
  end
  return nil
end
-- The guild list is asked for when the mailbox opens, so it is there when Open all needs it.
ns.on("MAIL_SHOW", function()
  local ask = C_GuildInfo and C_GuildInfo.GuildRoster or GuildRoster
  if ask and IsInGuild and IsInGuild() then pcall(ask) end
end)

-- What kind of mail it is, from its subject (the game's own subject formats) and sender.
function ns.mailKind(sender, subject, cod)
  if number(cod, 1) then return "cod" end
  local m = ns.subjectMatches
  if m(subject, AUCTION_SOLD_MAIL_SUBJECT) then return "sale" end
  if m(subject, AUCTION_EXPIRED_MAIL_SUBJECT) then return "expired" end
  if m(subject, AUCTION_REMOVED_MAIL_SUBJECT) then return "cancelled" end
  if m(subject, AUCTION_WON_MAIL_SUBJECT) then return "won" end
  if m(subject, AUCTION_OUTBID_MAIL_SUBJECT) then return "outbid" end
  if sender and ns.charByName(sender) then return "alt" end
  if text(sender) and inGuild(sender) then return "guild" end
  return "other"
end
-- The kind to show: mail saved before its sender was known as one of your characters says so now.
function ns.shownMailKind(mail)
  if (mail.k == nil or mail.k == "other" or mail.k == "guild") and text(mail.s) and ns.charByName(mail.s) then return "alt" end
  return mail.k
end

-- Reads the whole inbox into this character's saved mailbox.
function ns.readInbox()
  if not (GetInboxNumItems and GetInboxHeaderInfo) then return nil end
  local n, total = GetInboxNumItems()
  if not number(n) then return nil end
  local nowT, mails = ns.now(), {}
  for i = 1, n do
    local _, _, sender, subject, money, cod, daysLeft, _, _, returned = GetInboxHeaderInfo(i)
    if ns.secret(sender) or ns.secret(subject) then return nil end
    local mail = { s = text(sender), j = text(subject), m = number(money) and money or 0, cod = number(cod, 1) and cod or nil,
      ret = returned == true or nil, items = {} }
    mail.k = ns.mailKind(mail.s, mail.j, mail.cod)
    if number(daysLeft) then mail.exp = nowT + math.floor(daysLeft * DAY) end
    if GetInboxItem then
      for slot = 1, (ATTACHMENTS_MAX_RECEIVE or 16) do
        local ok, _, id, _, count = pcall(GetInboxItem, i, slot)
        if ok and number(id, 1) then mail.items[#mail.items + 1] = { id, number(count, 1) and count or 1 } end
      end
    end
    mails[#mails + 1] = mail
  end
  local char = ns.char()
  char.inbox = { at = nowT, mails = mails, total = number(total) and total or n }
  return char.inbox
end

-- Every character's mail, soonest to expire first. filter(mail, key) may leave some out.
function ns.allMail(filter)
  local out = {}
  for key, c in pairs(ns.db().chars) do
    local box = type(c) == "table" and type(c.inbox) == "table" and c.inbox
    for _, mail in ipairs(box and type(box.mails) == "table" and box.mails or {}) do
      if type(mail) == "table" and (not filter or filter(mail, key)) then out[#out + 1] = { key = key, mail = mail, seen = box.at } end
    end
  end
  table.sort(out, function(a, b)
    local x, y = a.mail.exp or math.huge, b.mail.exp or math.huge
    if x ~= y then return x < y end
    return a.key < b.key
  end)
  return out
end

-- Mail past its last day: the game returned or deleted it, though this character has not looked since.
function ns.mailGone(mail) return type(mail.exp) == "number" and mail.exp <= ns.now() end
local function worthKeeping(mail) return (mail.m or 0) > 0 or #(mail.items or {}) > 0 end
-- Mail with gold or items that runs out within `days` (returned to its sender or lost).
function ns.expiringMail(days)
  local limit = ns.now() + (days or WARN_DAYS) * DAY
  return ns.allMail(function(mail) return mail.exp and mail.exp <= limit and not ns.mailGone(mail) and worthKeeping(mail) end)
end

function ns.mailTotals()
  local t = { mails = 0, chars = 0, money = 0, items = 0, expiring = #ns.expiringMail() }
  local seen = {}
  for _, row in ipairs(ns.allMail(function(mail) return not ns.mailGone(mail) end)) do
    t.mails = t.mails + 1
    if not seen[row.key] then seen[row.key] = true; t.chars = t.chars + 1 end
    t.money = t.money + (row.mail.m or 0)
    for _, item in ipairs(row.mail.items or {}) do t.items = t.items + (item[2] or 1) end
  end
  return t
end

-- Sent mail ------------------------------------------------------------------------------------

local outgoing
local function readSendSlots()
  local items = {}
  if GetSendMailItem then
    for slot = 1, (ATTACHMENTS_MAX_SEND or 12) do
      local ok, _, id, _, count = pcall(GetSendMailItem, slot)
      if ok and number(id, 1) then items[#items + 1] = { id, number(count, 1) and count or 1 } end
    end
  end
  return items
end

function ns.noteSendMail(recipient, subject)
  local to = text(recipient)
  if not to then outgoing = nil; return end
  local money = GetSendMailMoney and GetSendMailMoney()
  local cod = GetSendMailCOD and GetSendMailCOD()
  outgoing = { to = to, j = text(subject), m = number(money, 1) and money or nil, cod = number(cod, 1) and cod or nil, items = readSendSlots() }
end

-- The mail left: log it, and when it went to one of your characters put what it carried in that
-- character's mailbox, so the Stock tab and tooltips count it before that character logs in.
function ns.mailSent()
  local o = outgoing
  outgoing = nil
  if not o then return end
  local entry = { t = ns.now(), c = ns.charKey(), to = o.to, j = o.j, m = o.m, cod = o.cod, items = o.items }
  local altKey = ns.charByName(o.to)
  if altKey and altKey ~= ns.charKey() then
    entry.alt = altKey
    local alt = ns.char(altKey)
    alt.mail = type(alt.mail) == "table" and alt.mail or {}
    for _, item in ipairs(o.items) do alt.mail[item[1]] = (alt.mail[item[1]] or 0) + item[2] end
    alt.inbox = type(alt.inbox) == "table" and alt.inbox or { mails = {} }
    alt.inbox.mails = type(alt.inbox.mails) == "table" and alt.inbox.mails or {}
    table.insert(alt.inbox.mails, { s = ns.playerName(), j = o.j, m = o.m or 0, cod = o.cod, items = o.items, k = "alt", exp = entry.t + 30 * DAY, transit = true })
    if ns.trackStockSince then ns.trackStockSince() end
  end
  local sent = store().sent
  table.insert(sent, 1, entry)
  while #sent > KEEP_SENT do table.remove(sent) end
  if ns.refresh then ns.refresh() end
  return entry
end

if hooksecurefunc and SendMail then
  hooksecurefunc("SendMail", function(recipient, subject) ns.noteSendMail(recipient, subject) end)
end
ns.on("MAIL_SEND_SUCCESS", function() ns.mailSent() end)
ns.on("MAIL_FAILED", function() outgoing = nil end)

local inboxPending, mailboxOpen
ns.on("MAIL_SHOW", function() mailboxOpen = true end)
ns.on("MAIL_CLOSED", function() mailboxOpen = false end)
local function readSoon()
  if inboxPending or not mailboxOpen then return end
  inboxPending = true
  ns.after(0.3, function() inboxPending = false; ns.readInbox(); if ns.refresh then ns.refresh() end end)
end
ns.on("MAIL_INBOX_UPDATE", readSoon)
-- The guild list may arrive after the inbox was read: guildmates' mail is labelled then.
ns.on("GUILD_ROSTER_UPDATE", function() guildAnswer = {}; readSoon() end)

-- Banker: where each group's items go ----------------------------------------------------------

-- Roles of your characters at the mailbox (17 December 2026, owner: "an alt list at the mail, like Blackthornes, to
-- quickly send mail to alts with professions, the banker, the asset manager or the AH flipper"). A character is the
-- banker (stores what your groups hold), the asset manager (keeps gear and recipes) or the AH flipper (posts your
-- trade goods). Each character holds one role at most; the banker is the same one the Mail tab's Banker page sets.
ns.MAIL_ROLES = { "flipper", "assets", "banker" }
ns.MAIL_ROLE_LABEL = { banker = "Banker", assets = "Asset manager", flipper = "AH flipper" }
-- Roles are kept by character key ("Amy Banker - Realm"), or by the name as typed for a character not seen yet.
local function roleId(name)
  local key = ns.charByName(name)
  if key then return key end
  name = plainName(name)
  return name ~= "" and ("name:" .. name) or nil
end
local function idName(id) return id:match("^name:(.*)$") or id:match("^(.-) %- ") or id end
local function roles()
  local m = store()
  if type(m.roles) ~= "table" then m.roles = {} end
  -- The banker chosen before roles existed counts as the banker.
  if m.banker then
    local taken = false
    for _, r in pairs(m.roles) do if r == "banker" then taken = true end end
    local id = roleId(m.banker)
    if not taken and id then m.roles[id] = "banker" end
  end
  return m.roles
end
function ns.mailRoleOf(name)
  local id = roleId(name)
  return id and roles()[id] or nil
end
-- The character name (as the mailbox takes it) that holds a role, or nil.
function ns.mailRoleHolder(role)
  local best
  for id, r in pairs(roles()) do
    if r == role and (not best or id < best) then best = id end
  end
  return best and idName(best) or nil
end
function ns.setMailRole(name, role)
  local id = roleId(name)
  if not id then return false end
  local list, m = roles(), store()
  if role ~= nil and not ns.MAIL_ROLE_LABEL[role] then return false end
  -- One holder per role.
  if role then for other, r in pairs(list) do if r == role then list[other] = nil end end end
  if list[id] == "banker" and role ~= "banker" then m.banker = nil end
  list[id] = role
  if role == "banker" then m.banker = idName(id) end
  if ns.refresh then ns.refresh() end
  return true
end
-- Right-click on the mailbox list: no role > AH flipper > asset manager > banker > no role.
function ns.cycleMailRole(name)
  local current = ns.mailRoleOf(name)
  local nextRole = ns.MAIL_ROLES[1]
  for i, r in ipairs(ns.MAIL_ROLES) do if r == current then nextRole = ns.MAIL_ROLES[i + 1] end end
  ns.setMailRole(name, nextRole)
  return nextRole
end

local function gearGroup(group)
  local g = ns.db().groups[group]
  local rule = type(g) == "table" and tostring(g.rule or "") or ""
  local text = (group .. " " .. rule):lower()
  return text:find("gear", 1, true) or text:find("recipe", 1, true)
end

-- The destination of an item: its top group's character; else, by role, gear and recipes to the asset manager and
-- other grouped goods to the AH flipper; else the banker.
function ns.mailDestination(id)
  local m = store()
  local group = ns.groupOf(id)
  if not group then return nil end
  local top = group:match("^([^`]+)") or group
  local to = m.to[top]
  if to == false then return nil end
  if to then return to end
  if gearGroup(group) then
    local assets = ns.mailRoleHolder("assets")
    if assets then return assets end
  end
  return ns.mailRoleHolder("flipper") or m.banker
end

-- Reagents in these bags that crafts queued for another character need: { name = { slots } }. A craft goes to the
-- first character that knows it, this one first; reagents for crafts only another character knows are mailed there.
function ns.reagentPlan()
  local plan = {}
  local queue = ns.craftStore and ns.craftStore().queue or {}
  local wanted = {}
  for _, e in ipairs(queue) do
    local crafters = ns.craftersOf and ns.craftersOf(e.key) or {}
    local who = crafters[1]
    if who and who ~= ns.charKey() then
      local r = ns.recipe and ns.recipe(e.key)
      for _, mat in ipairs(r and r.mats or {}) do
        wanted[mat[1]] = wanted[mat[1]] or {}
        wanted[mat[1]][who] = (wanted[mat[1]][who] or 0) + mat[2] * e.n
      end
    end
  end
  for id, item in pairs(ns.bagItems()) do
    for who, units in pairs(wanted[id] or {}) do
      local name = who:match("^(.-) %- ") or who
      plan[name] = plan[name] or {}
      local left = units
      for _, s in ipairs(item.slots) do
        if left <= 0 then break end
        plan[name][#plan[name] + 1] = { bag = s.bag, slot = s.slot, id = id, count = s.count }
        left = left - s.count
      end
    end
  end
  return plan
end

function ns.setMailTo(group, name)
  local m = store()
  if name ~= nil and name ~= false then name = plainName(name); if name == "" then name = nil end end
  if group == nil then
    -- The banker of this page is the mailbox list's Banker role: both change together.
    local list = roles()
    for id, r in pairs(list) do if r == "banker" then list[id] = nil end end
    m.banker = name or nil
    if name then list[roleId(name)] = "banker" end
  else m.to[group] = name end
  if ns.refresh then ns.refresh() end
end

-- What in these bags should be mailed, and to whom: { name = { {bag, slot, id, count}, ... } }.
function ns.mailPlan()
  local me = ns.charKey()
  local plan, order = {}, {}
  for id, item in pairs(ns.bagItems()) do
    local to = ns.mailDestination(id)
    if to and ns.charByName(to) ~= me and to:lower() ~= ns.playerName():lower() then
      if not plan[to] then plan[to] = {}; order[#order + 1] = to end
      for _, s in ipairs(item.slots) do plan[to][#plan[to] + 1] = { bag = s.bag, slot = s.slot, id = id, count = s.count } end
    end
  end
  table.sort(order)
  return plan, order
end

-- What goes to one character: its grouped goods and the reagents of its queued crafts, each slot once.
function ns.mailItemsFor(name)
  local plan = ns.mailPlan()
  local out, used = {}, {}
  local function add(list)
    for _, s in ipairs(list or {}) do
      local k = s.bag .. ":" .. s.slot
      if not used[k] then used[k] = true; out[#out + 1] = s end
    end
  end
  local wanted = ns.charByName(name)
  local function same(to) return to:lower() == plainName(name):lower() or (wanted and ns.charByName(to) == wanted) end
  for to, list in pairs(plan) do if same(to) then add(list) end end
  for to, list in pairs(ns.reagentPlan()) do if same(to) then add(list) end end
  return out
end

-- The mailbox's alt list: every other character of this house, its role, professions and what is ready for it.
function ns.mailAltList()
  local out = {}
  local alts = {}
  for _, row in ipairs(ns.altsReport and ns.altsReport() or {}) do alts[row.key] = row end
  for _, c in ipairs(ns.myCharacters()) do
    if c.key ~= ns.charKey() then
      local row = alts[c.key] or {}
      out[#out + 1] = { key = c.key, name = c.name, role = ns.mailRoleOf(c.name), profs = row.profs or {}, ready = #ns.mailItemsFor(c.name) }
    end
  end
  local order = { banker = 1, flipper = 2, assets = 3 }
  table.sort(out, function(a, b)
    local ra, rb = order[a.role or ""] or 9, order[b.role or ""] or 9
    if ra ~= rb then return ra < rb end
    if (a.ready > 0) ~= (b.ready > 0) then return a.ready > 0 end
    return a.name < b.name
  end)
  return out
end

-- (0.6.2) The To box: the name without the dash, and the box wide enough to show it whole. The game's box is narrow
-- and showed the end of a long Forever name ("wski Holyroller"), so alts that share a first name looked alike. It
-- widens up to the Postage label and, past that, uses a smaller font; it is fitted again when the text changes.
local toBox = {}
local function postageLeft(box)
  local frame = SendMailFrame
  if frame and frame.GetRegions then
    for _, r in ipairs({ frame:GetRegions() }) do
      if r and r.GetObjectType and r:GetObjectType() == "FontString" and r.GetText and POSTAGE_COLON and r:GetText() == POSTAGE_COLON and r.GetLeft then
        return r:GetLeft()
      end
    end
  end
  local money = SendMailCostMoneyFrame
  local left = money and money.GetLeft and money:GetLeft()
  if type(left) == "number" then return left - 70 end
  local boxLeft = box.GetLeft and box:GetLeft()
  if type(boxLeft) == "number" and type(toBox.width) == "number" then return boxLeft + toBox.width + 40 end
end
function ns.fitMailToBox()
  local box = SendMailNameEditBox
  if not box or not box.GetWidth or not box.SetWidth or not box.GetText then return end
  local width = box:GetWidth()
  if type(width) ~= "number" or width <= 0 then return end
  if not toBox.width then
    toBox.width = width
    toBox.font = box.GetFontObject and box:GetFontObject() or nil
    toBox.fontArgs = box.GetFont and { box:GetFont() } or {}
  end
  if not toBox.measure and box.CreateFontString then
    toBox.measure = box:CreateFontString(nil, "BACKGROUND")
    if toBox.measure and toBox.measure.SetAlpha then toBox.measure:SetAlpha(0) end
  end
  local m = toBox.measure
  if not m or not m.SetText or not m.GetStringWidth then return end
  local function need(fontObject)
    if fontObject and m.SetFontObject then m:SetFontObject(fontObject)
    elseif toBox.fontArgs[1] and m.SetFont then m:SetFont(unpack(toBox.fontArgs))
    else return 0 end
    m:SetText(box:GetText() or "")
    local w = m:GetStringWidth()
    return type(w) == "number" and (w + 22) or 0
  end
  local left, limit = box.GetLeft and box:GetLeft(), postageLeft(box)
  local most = (type(left) == "number" and type(limit) == "number") and math.max(toBox.width, limit - 6 - left) or toBox.width
  local wanted = need(toBox.font)
  local small = wanted > most and GameFontHighlightSmall
  if small then wanted = need(small) end
  if small and box.SetFontObject then box:SetFontObject(small)
  elseif toBox.font and box.SetFontObject then box:SetFontObject(toBox.font)
  elseif toBox.fontArgs[1] and box.SetFont then box:SetFont(unpack(toBox.fontArgs)) end
  box:SetWidth(math.min(most, math.max(toBox.width, wanted)))
end
function ns.fillMailToBox(to)
  local box = SendMailNameEditBox
  if not box or not box.SetText then return end
  box:SetText(ns.mailName(to))
  if not toBox.hooked and box.HookScript then
    toBox.hooked = true
    box:HookScript("OnTextChanged", function() ns.fitMailToBox() end)
  end
  ns.fitMailToBox()
  -- The start of the name in view (only when GoldCandle fills it, never while you type).
  if box.SetCursorPosition then box:SetCursorPosition(0) end
end

-- Items already attached for someone else: a new name in the To box would send them to the wrong character. Says so
-- and returns true; the player sends or takes them off first.
local function attachedForAnother(to)
  local box = SendMailNameEditBox
  if not (GetSendMailItem and box and box.GetText) then return false end
  local attached = false
  for slot = 1, (ATTACHMENTS_MAX_SEND or 12) do if GetSendMailItem(slot) then attached = true; break end end
  local now = box:GetText()
  if not attached or type(now) ~= "string" or now == "" or now:lower() == ns.mailName(to):lower() then return false end
  local a, b = ns.charByName(now), ns.charByName(to)
  if a and a == b then return false end
  ns.tell(string.format(L("Items are attached for %s: send them or take them off first."), now))
  return true
end

-- Fills the Send Mail page for one character (up to the attachment limit). Returns how many stacks went in,
-- or nil when items for another character are attached.
function ns.fillMailFor(to)
  if ns.inCombat() or not to then return 0 end
  if attachedForAnother(to) then return nil end
  ns.fillMailToBox(to)
  if SendMailSubjectEditBox and SendMailSubjectEditBox.SetText then SendMailSubjectEditBox:SetText("GoldCandle") end
  local free = 0
  for slot = 1, (ATTACHMENTS_MAX_SEND or 12) do
    if not (GetSendMailItem and GetSendMailItem(slot)) then free = free + 1 end
  end
  local use = C_Container and C_Container.UseContainerItem or UseContainerItem
  local added = 0
  for _, s in ipairs(ns.mailItemsFor(to)) do
    if added >= free or not use then break end
    use(s.bag, s.slot)
    added = added + 1
  end
  return added
end

-- Fills the Send Mail page for the first character with something to receive (up to the
-- attachment limit). Returns the name and how many stacks went in.
function ns.fillMail()
  if ns.inCombat() then return nil, 0 end
  local plan, order = ns.mailPlan()
  local to = order[1]
  if not to then return nil, 0 end
  if attachedForAnother(to) then return to, nil end
  ns.fillMailToBox(to)
  if SendMailSubjectEditBox and SendMailSubjectEditBox.SetText then SendMailSubjectEditBox:SetText("GoldCandle") end
  local free = 0
  for slot = 1, (ATTACHMENTS_MAX_SEND or 12) do
    if not (GetSendMailItem and GetSendMailItem(slot)) then free = free + 1 end
  end
  local use = C_Container and C_Container.UseContainerItem or UseContainerItem
  local added = 0
  for _, s in ipairs(plan[to]) do
    if added >= free or not use then break end
    use(s.bag, s.slot)
    added = added + 1
  end
  return to, added
end

-- Login: one line a day about mail that runs out soon.
ns.on("PLAYER_LOGIN", function()
  ns.after(14, function()
    local s = ns.db().settings
    local today = math.floor(ns.now() / DAY)
    if not ns.switchOn("mailReminder", true) or s.mailDay == today then return end
    local list = ns.expiringMail()
    if #list == 0 then return end
    s.mailDay = today
    local chars, names = {}, {}
    for _, row in ipairs(list) do
      if not chars[row.key] then chars[row.key] = true; names[#names + 1] = ns.shortChar and ns.shortChar(row.key) or row.key end
    end
    ns.tell(string.format(L("%d mails with items or gold run out within %d days on %s. /gc mail shows them."), #list, WARN_DAYS, table.concat(names, ", ")))
  end)
end)
