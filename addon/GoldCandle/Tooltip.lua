-- Tooltip: market value, the lowest listing, vendor price, cost and how many your characters hold.
-- Nothing is added in combat (tooltips in combat are where blocked-action errors come from).
local _, ns = ...
local L = ns.L

function ns.tooltipLines(id)
  id = ns.itemID(id)
  if not id then return {} end
  local lines = {}
  local e = ns.priceEntry(id)
  if e and (e.m or e.min) then
    lines[#lines + 1] = { L("Market"), ns.money(e.m or e.min) }
    if e.min then lines[#lines + 1] = { L("Lowest listed"), ns.money(e.min) .. "  |cff808080" .. ns.ago(e.seen) .. "|r" } end
  end
  local cost = ns.costBasis(id)
  if cost then lines[#lines + 1] = { L("Your cost"), ns.money(cost) } end
  local sell = ns.vendorSell(id)
  if sell and sell > 0 then lines[#lines + 1] = { L("Vendor"), ns.money(sell) } end
  local total, by = ns.holdings(id)
  if total > 0 then
    local parts = {}
    local keys = {}
    for key in pairs(by) do keys[#keys + 1] = key end
    table.sort(keys, function(a, b)
      local ta, tb = 0, 0
      for _, n in pairs(by[a]) do ta = ta + n end
      for _, n in pairs(by[b]) do tb = tb + n end
      return ta > tb
    end)
    for i, key in ipairs(keys) do
      if i > 4 then parts[#parts + 1] = "..."; break end
      local n = 0
      for _, v in pairs(by[key]) do n = n + v end
      parts[#parts + 1] = (key:match("^(.-) %- ") or key) .. " " .. n
    end
    lines[#lines + 1] = { string.format(L("You have %d"), total), table.concat(parts, ", ") }
    local info = ns.stockInfo and ns.stockInfo(id)
    if info and info.status ~= "fresh" then
      lines[#lines + 1] = { L("Sitting"), string.format(L("%d d"), math.floor(info.avgAge + 0.5)) .. "  " .. ns.statusTag(info.status) }
    end
  end
  local lesson = ns.lesson and ns.lesson(id)
  if lesson and lesson.grade ~= "new" then lines[#lines + 1] = { L("Flips"), ns.gradeTag(lesson.grade) } end
  local group = ns.groupOf(id)
  if group then lines[#lines + 1] = { L("Group"), (group:gsub("`", " > ")) } end
  return lines
end

local function decorate(tooltip, id)
  if ns.inCombat() or not id or ns.secret(id) then return end
  if ns.db().settings.tooltip == false then return end
  local lines = ns.tooltipLines(id)
  -- A GoldCandle row's own note (resale details, expected profit) goes with the item's lines,
  -- because the game rebuilds item tooltips and drops lines added after SetItemByID.
  local hint = tooltip == GameTooltip and ns.hoverHint
  if hint and hint.id ~= id then hint = nil end
  if #lines == 0 and not hint then return end
  tooltip:AddLine("|cffd4b038GoldCandle|r")
  for _, line in ipairs(lines) do tooltip:AddDoubleLine(line[1], line[2], 0.8, 0.8, 0.8, 1, 1, 1) end
  if hint then
    for text in (hint.text .. "\n"):gmatch("(.-)\n") do tooltip:AddLine(text, 0.95, 0.85, 0.5, true) end
  end
end

if TooltipDataProcessor and TooltipDataProcessor.AddTooltipPostCall and Enum and Enum.TooltipDataType then
  TooltipDataProcessor.AddTooltipPostCall(Enum.TooltipDataType.Item, function(tooltip, data)
    if tooltip ~= GameTooltip and tooltip ~= ItemRefTooltip then return end
    local id = type(data) == "table" and data.id
    local ok, err = pcall(decorate, tooltip, id)
    if not ok then ns.debug("tooltip", err) end
  end)
end
