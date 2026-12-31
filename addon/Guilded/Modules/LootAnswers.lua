-- The live loot list on the Loot and Council pages (roadmap SP4, 26 December 2026): one row per bid or council answer, best first, with an
-- Award button each, in place of a numbered text list the officer had to read and then type or pick a name from.
--
-- It only shows and starts what Bidding.lua and Council.lua do: a press runs their own award or vote command. An award takes two presses, and
-- the first one belongs to the player and not to the row: when a new bid moves the rows, "Confirm?" moves with its player, so a second press in
-- the same place can never award someone else.
local addonName, ns = ...
ns = ns or {}

local module = {}
ns.lootAnswers = module

local function L(text) return ns.L and ns.L(text) or text end

local PER_PAGE, ROW, HEAD = 6, 20, 22
module.PER_PAGE, module.HEIGHT = PER_PAGE, HEAD + PER_PAGE * ROW
local CONFIRM_SECONDS = 10

local function moduleOn(key) return not ns.moduleActive or ns.moduleActive(key) end
local function officer() return ns.isOfficer ~= nil and ns.isOfficer() == true end

local function bidList()
  local auction = ns.bidding and ns.bidding.current
  if not auction then return nil end
  local items = {}
  for i, bid in ipairs(ns.bidding.rankedBids(auction)) do
    items[i] = { name = bid.name, answer = string.format("%d GP", bid.amount), pr = bid.pr, note = bid.belowMin and L("below min EP") or "",
      lit = not auction.open and i == 1, act = "award", command = "bid award " .. ns.util.nameArg(bid.name) }
  end
  return { id = "bid" .. tostring(auction.id), head = ns.bidding.headText(), items = items, empty = L("No bids yet.") }
end

-- gp: what the Council page's GP box says. Priority loot has a set price, so it never uses the box.
local function councilList(gp)
  local session = ns.council and ns.council.current
  if not session then return nil end
  local items, ranked, group, rank = {}, ns.council.ranked(), nil, nil
  for _, r in ipairs(ranked) do
    local item = { name = r.name, answer = ns.council.answerText(session, r), pr = session.kind ~= "roll" and r.pr or nil, note = table.concat(ns.council.notes(r), ", "), lit = r.reserved and true or false }
    if session.kind == "priority" then
      -- The highest priority (or the winner of the visible roll) is the only one who can get it, once the time is up.
      if not session.open and session.eligibleWinner == r.name then item.act, item.command, item.lit = "award", "council award " .. ns.util.nameArg(r.name), true end
    elseif session.kind == "roll" then
      -- Two groups, main spec above off-spec; in each, the fewest +1, then the roll. The first in line is lit; officers can name anyone.
      if r.tier ~= group then
        group, rank = r.tier, 0
        local count = 0
        for _, other in ipairs(ranked) do if other.tier == r.tier then count = count + 1 end end
        items[#items + 1] = { header = string.format("%s (%d)", L(r.tier == "os" and "Off-spec" or "Main spec"), count) }
      end
      rank = rank + 1
      item.rank = rank
      if not session.open then item.act, item.command = "award", "council award " .. ns.util.nameArg(r.name) end
      item.lit = session.eligibleWinner == r.name
    else
      item.act, item.command = "award", "council award " .. ns.util.nameArg(r.name) .. " " .. math.max(0, math.floor(tonumber(gp) or 0))
    end
    items[#items + 1] = item
  end
  return { id = "council" .. tostring(session.id), head = ns.council.headText(), items = items, empty = ns.council.emptyText() }
end

-- Another officer's council: their list, to vote on.
local function voteList()
  local voting = ns.council and ns.council.voting
  if not voting then return nil end
  local items = {}
  for i, entry in ipairs(voting.candidates) do
    local tier = ns.council.TIERS[entry.tier]
    items[i] = { name = entry.name, answer = tier and L(tier.label) or entry.tier, note = voting.mine == entry.name and L("your vote") or "",
      lit = voting.mine == entry.name, act = "vote", command = "council vote " .. ns.util.nameArg(entry.name) }
  end
  return { id = "vote" .. tostring(voting.id), head = string.format(L("Vote for %s"), "|cffffd100" .. tostring(voting.item) .. "|r"), items = items, empty = "" }
end

-- What a page shows now: a council on this PC first, then another officer's vote, then (Loot page) the bids.
function module.current(withBids, gp)
  local list = moduleOn("council") and (councilList(gp) or voteList()) or nil
  if list then return list end
  if withBids then
    if not moduleOn("bidding") or not ns.bidding then return nil end
    return bidList() or { id = "none", head = L("No bidding running."), items = {}, empty = "" }
  end
  return { id = "none", head = moduleOn("council") and ns.council and ns.council.idleText() or "", items = {}, empty = "" }
end

-- ui: { newLabel, newButton, at, width, run } from the window (Minimap.lua). opts: { bids = true on the Loot page, gp = function }.
function module.build(parent, ui, opts)
  opts = opts or {}
  local board = { page = 1, rows = {} }
  local width = ui.width
  local frame = CreateFrame("Frame", nil, parent)
  frame:SetSize(width, module.HEIGHT)
  board.frame = frame
  board.head = ui.newLabel(frame, "", "GameFontHighlightSmall")
  ui.at(board.head, frame, 0, -3); board.head:SetWidth(width - 118); board.head:SetJustifyH("LEFT")
  if board.head.SetWordWrap then board.head:SetWordWrap(false) end
  board.empty = ui.newLabel(frame, "", "GameFontDisableSmall")
  ui.at(board.empty, frame, 0, -HEAD - 3)

  local function press(row)
    local item = row.item
    if not item then return end
    if item.act == "award" and board.armed ~= item.name and C_Timer and C_Timer.After then
      board.armed, board.armedAt = item.name, (board.armedAt or 0) + 1
      local mine = board.armedAt
      C_Timer.After(CONFIRM_SECONDS, function() if board.armedAt == mine and board.armed then board.armed = nil; board.draw() end end)
      board.draw()
      return
    end
    board.armed = nil
    if ui.run then ui.run(item.command) end
    if item.act == "award" and opts.awarded then opts.awarded() end
    board.draw()
  end

  for i = 1, PER_PAGE do
    local row = CreateFrame("Frame", nil, frame)
    row:SetPoint("TOPLEFT", frame, "TOPLEFT", 0, -HEAD - (i - 1) * ROW); row:SetSize(width, ROW)
    row.lit = row:CreateTexture(nil, "BACKGROUND"); row.lit:SetAllPoints(); row.lit:SetColorTexture(0.83, 0.69, 0.22, 0.16)
    row.zebra = row:CreateTexture(nil, "BACKGROUND", nil, -1); row.zebra:SetAllPoints(); row.zebra:SetColorTexture(1, 1, 1, i % 2 == 0 and 0.035 or 0)
    -- Made with the longest of its three words, so it never changes width under the mouse.
    row.button = ui.newButton(row, "Confirm?", 84, function() press(row) end, 18)
    row.button:ClearAllPoints(); row.button:SetPoint("RIGHT", row, "RIGHT", -2, 0)
    local function put(key, x, w, align)
      row[key] = ui.newLabel(row, "", "GameFontHighlightSmall")
      row[key]:ClearAllPoints(); row[key]:SetPoint("TOPLEFT", row, "TOPLEFT", x, -4); row[key]:SetWidth(w); row[key]:SetJustifyH(align)
      if row[key].SetWordWrap then row[key]:SetWordWrap(false) end
    end
    put("rank", 0, 22, "RIGHT"); put("name", 30, 118, "LEFT"); put("answer", 150, 108, "LEFT"); put("pr", 258, 56, "RIGHT"); put("note", 322, width - 322 - 94, "LEFT")
    -- What the player wears is often longer than its place: the whole note shows under the mouse.
    if row.EnableMouse then row:EnableMouse(true) end
    row:SetScript("OnEnter", function(self)
      if not (GameTooltip and self.item and self.item.note and self.item.note ~= "") then return end
      GameTooltip:SetOwner(self, "ANCHOR_TOP"); GameTooltip:AddLine(ns.displayName and ns.displayName(self.item.name) or self.item.name, 1, 0.82, 0)
      GameTooltip:AddLine(self.item.note, 1, 1, 1, true); GameTooltip:Show()
    end)
    row:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    board.rows[i] = row
  end
  board.previous = ui.newButton(frame, "<", 24, function() board.page = board.page - 1; board.draw() end, 18)
  board.following = ui.newButton(frame, ">", 24, function() board.page = board.page + 1; board.draw() end, 18)
  board.pageLabel = ui.newLabel(frame, "", "GameFontHighlightSmall")
  ui.at(board.previous, frame, width - 112, 0); ui.at(board.following, frame, width - 26, 0); ui.at(board.pageLabel, frame, width - 84, -3)
  board.pageLabel:SetWidth(50); board.pageLabel:SetJustifyH("CENTER")

  function board.draw()
    local list = module.current(opts.bids, opts.gp and opts.gp())
    if not list then frame:Hide() return end
    frame:Show()
    if board.id ~= list.id then board.id, board.page, board.armed = list.id, 1, nil end
    local pages = math.max(1, math.ceil(#list.items / PER_PAGE))
    board.page = math.max(1, math.min(pages, board.page))
    board.head:SetText(list.head)
    board.empty:SetText(#list.items == 0 and list.empty or "")
    local panel, canAct = ns.dungeonScorePanel, officer()
    for i, row in ipairs(board.rows) do
      local index = (board.page - 1) * PER_PAGE + i
      local item = list.items[index]
      row.item = item
      if item and item.header then
        for _, key in ipairs({ "rank", "answer", "pr", "note" }) do row[key]:SetText("") end
        row.name:SetText("|cffffd100" .. item.header .. "|r")
        row.lit:Hide(); row.button:Hide(); row:Show()
      elseif item then
        local name = ns.displayName and ns.displayName(item.name) or item.name
        local facts = panel and panel.rosterFacts and panel.rosterFacts(item.name)
        row.rank:SetText(tostring(item.rank or index))
        row.name:SetText(panel and panel.classColored and panel.classColored(name, facts and facts.class) or name)
        row.answer:SetText(item.answer)
        row.pr:SetText(item.pr and string.format("PR %.2f", item.pr) or "")
        row.note:SetText(item.note ~= "" and ("|cff999999" .. item.note .. "|r") or "")
        if item.lit then row.lit:Show() else row.lit:Hide() end
        if item.act and canAct then
          row.button:SetText(L(item.act == "vote" and "Vote" or (board.armed == item.name and "Confirm?" or "Award")))
          row.button:Show()
        else row.button:Hide() end
        row:Show()
      else row:Hide() end
    end
    for _, widget in ipairs({ board.previous, board.following, board.pageLabel }) do if pages > 1 then widget:Show() else widget:Hide() end end
    if board.page <= 1 then board.previous:Disable() else board.previous:Enable() end
    if board.page >= pages then board.following:Disable() else board.following:Enable() end
    board.pageLabel:SetText(board.page .. " / " .. pages)
  end
  return board
end
