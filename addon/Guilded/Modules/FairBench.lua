-- The fair bench in game (ROADMAP NV4, 31 Dec 2026): while an officer fills a raid, who of its sign-ups sat out lately.
--
-- At the bottom of the officers' Raid page, under the raid night check. The bot counts it as the raid plan on the website does
-- (services/fair-bench-addon.ts): the last eight finished raids of the same core, and only raiders its attendance marked as benched. The
-- companion writes it beside the standings, in officers' files only:
--   GuildedFairBench = { { id, title, at, nights, signed = { T, H, D }, places = { T, H, D } (0: no limit),
--     players = { { name, "T"|"H"|"D", CLASS, raids sat out, raids recorded, "W" when on the waitlist now }, ... } }, ... }
-- Advice only: absence, missing data, points and performance never count, and nothing is changed, whispered or posted. Without such a
-- file (no bot, a member, no core raid with a history) the section is not there.
local _, ns = ...
ns = ns or {}
local M = { at = 1 }
ns.fairBench = M

local DOT = " \194\183 "
local RAID_GRACE = 4 * 3600 -- as the raid night check: a raid stays this long after its start
local MAX_ROWS, ROW = 10, 18
local ROLE = { T = "Tank", H = "Healer", D = "DPS" }

local function L(text) return ns.L and ns.L(text) or text end
local function whole(v) v = tonumber(v); return v and v > 0 and math.floor(v) or 0 end

-- The raids to show, nearest first: { title, at, nights, crowded = { { role, signed, places } }, players = { { name, role, class, benches, recorded, waiting } } }.
function M.raids()
  local out, now = {}, ns.util.serverTime()
  for _, raw in ipairs(type(GuildedFairBench) == "table" and GuildedFairBench or {}) do
    local at = type(raw) == "table" and ns.util.isoEpoch(raw.at) or nil
    if at and now - at <= RAID_GRACE and whole(raw.nights) > 0 then
      local raid = { title = tostring(raw.title or ""), at = at, nights = whole(raw.nights), crowded = {}, players = {} }
      for _, role in ipairs({ "T", "H", "D" }) do
        local signed, places = whole(type(raw.signed) == "table" and raw.signed[role]), whole(type(raw.places) == "table" and raw.places[role])
        if places > 0 and signed > places then raid.crowded[#raid.crowded + 1] = { role = role, signed = signed, places = places } end
      end
      for _, row in ipairs(type(raw.players) == "table" and raw.players or {}) do
        if type(row) == "table" and type(row[1]) == "string" and whole(row[4]) > 0 then
          raid.players[#raid.players + 1] = { name = row[1], role = ROLE[row[2]] and row[2] or "D", class = row[3], benches = whole(row[4]), recorded = math.max(whole(row[5]), whole(row[4])), waiting = row[6] == "W" }
        end
      end
      out[#out + 1] = raid
    end
  end
  return out
end

function M.headline(raid) return raid.title .. DOT .. (type(raid.at) == "number" and ns.util.dayText(raid.at) or ns.util.whenText(raid.at) or "?") end

function M.summary(raid)
  if #raid.players == 0 then return string.format(L("None of the sign-ups sat out in this core's last %d raids."), raid.nights) end
  return string.format(L("Who sat out in this core's last %d raids. Advice only: you choose who goes."), raid.nights)
end

-- "More sign-ups than places: DPS 12 for 10. ..." or "" when everybody fits.
function M.crowdText(raid)
  if #raid.crowded == 0 then return "" end
  local parts = {}
  for _, row in ipairs(raid.crowded) do parts[#parts + 1] = string.format(L("%s %d for %d"), L(ROLE[row.role]), row.signed, row.places) end
  return string.format(L("More sign-ups than places: %s."), table.concat(parts, ", ")) .. (#raid.players > 0 and " " .. L("Give the names at the top a place first.") or "")
end

function M.rowText(row)
  local text = string.format(L("sat out %d of %d"), row.benches, row.recorded)
  if row.waiting then text = text .. DOT .. "|cffffb040" .. L("on the waitlist now") .. "|r" end
  return text
end

-- ---------------------------------------------------------------------
-- The bottom of the Raid page (Minimap.lua passes its widget helpers)
-- ---------------------------------------------------------------------

local section
local function textHeight(label)
  local height = label.GetStringHeight and label:GetStringHeight()
  return type(height) == "number" and height > 0 and height or 12
end

-- `ui` = { newLabel, newButton, at, tip, relayout, width, above }: above() is how far down the page is already used.
function M.buildSection(page, ui)
  section = { page = page, ui = ui, rows = {} }
  local s = section
  s.rule = ns.skin and ns.skin.divider and ns.skin.divider(page) or nil
  s.title = ui.newLabel(page, "Fair bench", "GameFontNormalLarge")
  s.following = ui.tip(ui.newButton(page, "Next raid", 130, function() M.at = M.at + 1; M.refresh() end), "Shows the next core raid's sign-ups.")
  s.headline = ui.newLabel(page, "", "GameFontHighlight")
  s.summary = ui.newLabel(page, "", "GameFontHighlightSmall")
  s.crowd = ui.newLabel(page, "", "GameFontNormalSmall")
  for _, label in ipairs({ s.headline, s.summary, s.crowd }) do label:SetWidth(ui.width) end
  for i = 1, MAX_ROWS do
    local row = { name = ui.newLabel(page, "", "GameFontHighlightSmall"), role = ui.newLabel(page, "", "GameFontDisableSmall"), text = ui.newLabel(page, "", "GameFontHighlightSmall") }
    row.name:SetWidth(210); row.role:SetWidth(90); row.text:SetWidth(ui.width - 316)
    for _, label in pairs(row) do if label.SetWordWrap then label:SetWordWrap(false) end end
    s.rows[i] = row
  end
  M.refresh()
end

-- How far down the page reaches with this section, or nil when it is not shown.
function M.bottom() return section and section.bottom or nil end

local function show(widget, on) if widget then if on then widget:Show() else widget:Hide() end end end

-- Lays the section out under what is above it. Called again whenever that grows or shrinks.
function M.refresh()
  local s = section
  if not s then return end
  local ui, raids = s.ui, M.raids()
  if M.at > #raids then M.at = 1 end
  local raid = raids[M.at]
  show(s.rule, raid ~= nil); show(s.title, raid ~= nil); show(s.headline, raid ~= nil); show(s.summary, raid ~= nil)
  show(s.following, #raids > 1)
  local y = -(ui.above() or 262) - 6
  if raid and s.rule then
    s.rule:ClearAllPoints()
    s.rule:SetPoint("TOPLEFT", s.page, "TOPLEFT", 0, y)
    s.rule:SetPoint("TOPRIGHT", s.page, "TOPLEFT", ui.width, y)
  end
  local function line(label, text, gap)
    label:SetText(text)
    show(label, text ~= "")
    if text == "" then return end
    ui.at(label, s.page, 0, y)
    y = y - textHeight(label) - gap
  end
  if raid then
    ui.at(s.title, s.page, 0, y - 20); ui.at(s.following, s.page, ui.width - 130, y - 18)
    y = y - 44
    line(s.headline, M.headline(raid), 6)
    line(s.summary, M.summary(raid), 6)
  end
  line(s.crowd, raid and M.crowdText(raid) or "", 6)
  local panel = ns.dungeonScorePanel
  for i, row in ipairs(s.rows) do
    local player = raid and raid.players[i]
    for _, label in pairs(row) do show(label, player ~= nil and player ~= false) end
    if player then
      local name = ns.displayName and ns.displayName(player.name) or player.name
      row.name:SetText(panel and panel.classColored and panel.classColored(name, player.class) or name)
      row.role:SetText(L(ROLE[player.role])); row.text:SetText(M.rowText(player))
      ui.at(row.name, s.page, 0, y); ui.at(row.role, s.page, 216, y); ui.at(row.text, s.page, 312, y)
      y = y - ROW
    end
  end
  s.bottom = raid and -y or nil
  if ui.relayout then ui.relayout() end
end
