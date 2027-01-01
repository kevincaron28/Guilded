local _, ns = ...
local L = ns.L

-- Daily routine helpers (17 December 2026, owner: "my daily routine will be super simple with the addon and I'm sure
-- to make a profit"; gaps found in the in-game review of 0.5.2 against TSM, Blackthornes Tradeskills and Auctionator):
--   * posting history of an item (posted, sold, expired, cancelled over 30 days) on the Post and Cancel rows;
--   * bank restock: at the bank, one click takes what your groups post into your bags, up to each rule's cap;
--   * a line at login with the gold and items waiting in your characters' mailboxes;
--   * /gc post, /gc cancel, /gc buy, /gc run and /gc next for macros and key presses;
--   * /candle and /goldc as names that never fall back to a chat channel when GoldCandle is off.

local DAY = 86400

-- Posting history -----------------------------------------------------------------------------------------------------

-- What happened to an item's listings in the last `days` days: { posted, sold, expired, cancelled, soldQty, avg, rate }.
-- rate is the share of listed units that sold (nil when nothing was posted).
function ns.postingHistory(id, days)
  id = ns.itemID(id)
  local out = { posted = 0, sold = 0, expired = 0, cancelled = 0, soldQty = 0, postedQty = 0 }
  if not id then return out end
  local since = ns.now() - (days or 30) * DAY
  local ledger = ns.db().ledger
  local total = 0
  for _, r in ipairs(ledger.posts or {}) do
    if r.i == id and (r.t or 0) >= since then out.posted = out.posted + 1; out.postedQty = out.postedQty + (r.q or 1) end
  end
  for _, r in ipairs(ledger.sales or {}) do
    local rid = r.i or ns.idFromName(r.n)
    if rid == id and (r.t or 0) >= since and r.s ~= "Vendor" then
      out.sold = out.sold + 1
      out.soldQty = out.soldQty + (r.q or 1)
      total = total + ns.rowGross(r)
    end
  end
  for _, r in ipairs(ledger.expired or {}) do if r.i == id and (r.t or 0) >= since then out.expired = out.expired + (r.q or 1) end end
  for _, r in ipairs(ledger.cancelled or {}) do if r.i == id and (r.t or 0) >= since then out.cancelled = out.cancelled + (r.q or 1) end end
  if out.soldQty > 0 then out.avg = math.floor(total / out.soldQty + 0.5) end
  local tried = out.soldQty + out.expired
  if tried > 0 then out.rate = out.soldQty / tried end
  return out
end

-- One line for a row's tooltip: "30 days: posted 6, sold 14 at 1g 20s on average (70%), 6 expired."
function ns.postingHistoryText(id)
  local h = ns.postingHistory(id, 30)
  if h.posted == 0 and h.soldQty == 0 and h.expired == 0 then return L("30 days: never posted yet.") end
  local parts = { string.format(L("30 days: posted %d, sold %d"), h.posted, h.soldQty) }
  if h.avg then parts[#parts + 1] = string.format(L("at %s on average"), ns.money(h.avg, true)) end
  if h.rate then parts[#parts] = string.format("%s (%d%%)", parts[#parts], math.floor(h.rate * 100 + 0.5)) end
  if h.expired > 0 then parts[#parts + 1] = string.format(L("%d expired"), h.expired) end
  if h.cancelled > 0 then parts[#parts + 1] = string.format(L("%d cancelled"), h.cancelled) end
  return table.concat(parts, ", ")
end

-- Bank restock --------------------------------------------------------------------------------------------------------

local bankOpen = false
ns.on("BANKFRAME_OPENED", function() bankOpen = true end)
ns.on("BANKFRAME_CLOSED", function() bankOpen = false end)
function ns.bankIsOpen() return bankOpen end

local function slotOf(bag, slot)
  local api = C_Container
  if api and api.GetContainerItemInfo then
    local info = api.GetContainerItemInfo(bag, slot)
    if type(info) == "table" and not ns.secret(info.itemID) then return info.itemID, info.stackCount or 1, info.isBound end
  end
end
local function slotsIn(bag)
  local api = C_Container
  local n = api and api.GetContainerNumSlots and api.GetContainerNumSlots(bag) or 0
  return (type(n) == "number" and not ns.secret(n)) and n or 0
end
local function freeBagSlots()
  local free = 0
  for _, bag in ipairs(ns.bagIDs("bags")) do
    local api = C_Container
    local n = api and api.GetContainerNumFreeSlots and api.GetContainerNumFreeSlots(bag)
    if type(n) == "number" and not ns.secret(n) then free = free + n end
  end
  return free
end

-- Units of an item this character has up on the auction house (its last read of its auctions).
local function listedHere(id)
  local units = 0
  for _, a in ipairs(ns.ownedAuctions or {}) do
    -- The list readOwnedAuctions makes: active auctions only, as { id, qty }.
    if a.id == id then units = units + (a.qty or 1) end
  end
  return units
end

-- What to take from the bank: for each grouped item, up to its rule's cap less what is in the bags and on the house.
-- Returns { { bag, slot, id, count } } in bank order and the number of items it covers.
function ns.restockPlan()
  local plan, want = {}, {}
  local inBags = ns.bagItems()
  local items = 0
  for _, bag in ipairs(ns.bagIDs("bank")) do
    for slot = 1, slotsIn(bag) do
      local id, count, bound = slotOf(bag, slot)
      if id and not bound and ns.groupOf(id) and not (ns.override and ns.override(id) and ns.override(id).noPost) then
        if want[id] == nil then
          local rule = ns.ruleOf(id)
          local cap = rule and rule.cap or 0
          want[id] = math.max(0, cap - (inBags[id] and inBags[id].qty or 0) - listedHere(id))
          if want[id] > 0 then items = items + 1 end
        end
        if want[id] > 0 then
          plan[#plan + 1] = { bag = bag, slot = slot, id = id, count = count }
          want[id] = want[id] - count
        end
      end
    end
  end
  return plan, items
end

-- Moves the plan's stacks into the bags (one click; the bank must be open). Returns stacks moved and stacks left.
function ns.restockFromBank()
  if ns.inCombat() or not bankOpen then return 0, 0 end
  local plan = ns.restockPlan()
  local use = C_Container and C_Container.UseContainerItem or UseContainerItem
  local free, moved = freeBagSlots(), 0
  for _, s in ipairs(plan) do
    if moved >= free or not use then break end
    use(s.bag, s.slot)
    moved = moved + 1
  end
  return moved, #plan - moved
end

function ns.restockCommand()
  if not bankOpen then ns.tell(L("Open your bank first: GoldCandle then takes what your groups post into your bags.")); return end
  local moved, left = ns.restockFromBank()
  if moved == 0 and left == 0 then ns.tell(L("Nothing to take: your bags and auctions already hold what your rules post."))
  else ns.tell(string.format(L("%d stacks taken from the bank to post%s."), moved, left > 0 and string.format(L(", %d more once your bags have room"), left) or "")) end
end

-- Login: gold and items waiting in mail ---------------------------------------------------------------------------

function ns.mailWaitingLine()
  local money, items, chars = 0, 0, {}
  for _, row in ipairs(ns.allMail and ns.allMail() or {}) do
    local m = row.mail
    if type(m) == "table" and not m.transit and not ns.mailGone(m) then
      local gold = (m.m or 0)
      local n = 0
      for _, it in ipairs(type(m.items) == "table" and m.items or {}) do n = n + ((type(it) == "table" and it[2]) or 1) end
      if gold > 0 or n > 0 then
        money, items = money + gold, items + n
        chars[row.key] = true
      end
    end
  end
  if money == 0 and items == 0 then return nil end
  local names = {}
  for key in pairs(chars) do names[#names + 1] = ns.shortChar and ns.shortChar(key) or key end
  table.sort(names)
  return string.format(L("Waiting in mail: %s and %d items on %s. Open all at a mailbox."), ns.ownMoney(money), items, table.concat(names, ", "))
end
ns.on("PLAYER_LOGIN", function()
  ns.after(16, function()
    if not ns.switchOn("mailWaiting", true) then return end
    local line = ns.mailWaitingLine()
    if line then ns.tell(line) end
  end)
end)

-- Slash shortcuts for macros -------------------------------------------------------------------------------------------

-- /gc post | cancel | buy: opens that scan (a second press does its next click); /gc run: the daily run's next click;
-- /gc next: the next click of whatever is on screen. A macro key press counts as a click for the auction house.
function ns.actionCommand(cmd)
  if not ns.ahOpen then ns.tell(L("Open the auction house first.")); return end
  if ns.outcomeLocked and ns.outcomeLocked() then ns.tell(L("The auction house did not answer. Close and reopen it to go on.")); return end
  if cmd == "run" then ns.routineKey()
  elseif cmd == "next" then if ns.currentRow() then ns.nextAction() else ns.routineKey() end
  else
    local scan = ns.scan
    if scan and scan.kind == cmd and ns.currentRow() then ns.nextAction()
    elseif not (scan and scan.kind == cmd and not scan.finished) then
      if cmd == "post" then ns.startPost() elseif cmd == "cancel" then ns.startCancel() else ns.startBuy() end
      if ns.selectView then ns.selectView(cmd) end
    end
  end
  if ns.refresh then ns.refresh() end
end
