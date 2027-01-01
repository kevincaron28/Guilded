-- Tooltip: market value, the lowest listing, vendor price, cost and how many your characters hold.
-- Nothing is added in combat (tooltips in combat are where blocked-action errors come from).
local _, ns = ...
local L = ns.L

function ns.tooltipLines(id)
  id = ns.itemID(id)
  if not id then return {} end
  local lines = {}
  local e = ns.priceConfidence and ns.priceConfidence(id) or ns.priceEntry(id)
  if e and (e.market or e.m or e.min) then
    local market = e.market or e.m
    local age = e.age
    local provenance = e.source or "GoldCandle"
    if age then
      provenance = provenance .. " \194\183 " .. ns.ago(ns.now() - age)
    else
      provenance = provenance .. " \194\183 " .. L("age unknown")
    end
    if e.stale then provenance = provenance .. " \194\183 " .. L("stale") end
    if market then lines[#lines + 1] = { L("Market"), ns.money(market) .. "  |cff808080" .. provenance .. "|r" } end
    local low = ns.newestLowest and ns.newestLowest(id)
    if low then lines[#lines + 1] = { L("Lowest listed"), ns.money(low.min) .. "  |cff808080" .. low.source .. " \194\183 " .. ns.ago(ns.now() - low.age) .. "|r" }
    elseif e.min then lines[#lines + 1] = { L("Lowest listed"), ns.money(e.min) .. "  |cff808080" .. provenance .. "|r" } end
  end
  -- Sells fast / slowly (GP8): the GoldCandle app's units sold in the last 24 hours against units listed now.
  local speed, sold, listed = ns.saleSpeed(id)
  if speed then
    lines[#lines + 1] = { L("Sells"), string.format("%s  |cff808080%s|r", speed == "fast" and ("|cff40c040" .. L("fast") .. "|r") or ("|cffe0a040" .. L("slowly") .. "|r"),
      string.format(L("%d sold in 24 h, %d listed"), sold, listed)) }
  end
  local trend = ns.priceTrend and ns.trendText(ns.priceTrend(id))
  if trend then lines[#lines + 1] = { L("Lowest price, 7 days"), trend } end
  local cost = ns.costBasis(id)
  if cost then lines[#lines + 1] = { L("Your cost"), ns.money(cost) } end
  local sell = ns.vendorSell(id)
  if sell and sell > 0 then lines[#lines + 1] = { L("Vendor"), ns.money(sell) } end
  local total, by, ages = ns.holdings(id)
  if total > 0 then
    local keys = {}
    for key, places in pairs(by) do
      local quantity = 0
      for _, n in pairs(places) do quantity = quantity + n end
      keys[#keys + 1] = { key = key, quantity = quantity }
    end
    table.sort(keys, function(a, b)
      if a.quantity ~= b.quantity then return a.quantity > b.quantity end
      return a.key < b.key
    end)
    local localTotal = ns.holdings(id, "house")
    lines[#lines + 1] = { L("Recorded holdings"), string.format(L("%d in this market \194\183 %d across characters"), localTotal, total) }
    for i, row in ipairs(keys) do
      if i > 4 then lines[#lines + 1] = { L("Other characters"), tostring(#keys - 4) }; break end
      local places = {}
      for _, where in ipairs({ "bags", "bank", "mail", "auctions" }) do
        local quantity = by[row.key][where]
        if quantity then
          local seen = ages[row.key][where]
          places[#places + 1] = string.format("%s %d (%s)", L(where), quantity, seen and ns.ago(seen) or L("age unknown"))
        end
      end
      lines[#lines + 1] = { row.key, table.concat(places, " \194\183 ") }
    end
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
  local lines = ns.db().settings.tooltip == false and {} or ns.tooltipLines(id)
  -- A GoldCandle row's own note (resale details, expected profit) goes with the item's lines,
  -- because the game rebuilds item tooltips and drops lines added after SetItemByID.
  local hint = tooltip == GameTooltip and ns.hoverHint
  if hint and hint.id ~= id then hint = nil end
  if ns.noteTooltipItem then ns.noteTooltipItem(tooltip, id) end
  local chart = ns.updateChart and ns.updateChart(tooltip, id)
  if #lines == 0 and not hint then return end
  if #lines > 0 then tooltip:AddLine("|cffd4b038GoldCandle|r") end
  for _, line in ipairs(lines) do tooltip:AddDoubleLine(line[1], line[2], 0.8, 0.8, 0.8, 1, 1, 1) end
  if #lines > 0 and not chart and ns.chartKey and ns.chartKey() then
    tooltip:AddLine(string.format(L("Hold %s for the price chart"), ns.chartKeyLabel()), 0.5, 0.5, 0.5)
  end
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
