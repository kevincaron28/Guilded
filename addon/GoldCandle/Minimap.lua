-- Minimap button: click opens GoldCandle, right-click the Mail tab, drag moves it around the
-- minimap. Its tooltip sums up gold, the last 24 hours, auctions and mail. /gc minimap hides it.
local _, ns = ...
local L = ns.L

local button

local function place()
  if not button then return end
  local angle = math.rad(tonumber(ns.db().settings.minimapAngle) or 200)
  local radius = ((Minimap and Minimap.GetWidth and Minimap:GetWidth()) or 140) / 2 + 6
  button:ClearAllPoints()
  button:SetPoint("CENTER", Minimap, "CENTER", math.cos(angle) * radius, math.sin(angle) * radius)
end

function ns.minimapTooltip(tooltip)
  tooltip:AddLine("|cffd4b038GoldCandle|r")
  local progress, total, goal = ns.goalProgress()
  tooltip:AddDoubleLine(L("Gold on your characters"), ns.ownMoney(total), 0.8, 0.8, 0.8, 1, 1, 1)
  if progress then tooltip:AddDoubleLine(L("Gold goal"), string.format("%d%% %s %s", math.floor(progress * 100), L("of"), ns.ownMoney(goal)), 0.8, 0.8, 0.8, 1, 1, 1) end
  local t = ns.flipTotals(ns.now() - 86400, nil)
  tooltip:AddDoubleLine(L("Profit, last 24 hours"), ns.signedMoney(t.profit), 0.8, 0.8, 0.8, 1, 1, 1)
  local a = ns.listingTotals()
  tooltip:AddDoubleLine(L("Auctions up"), string.format(L("%d (%d undercut)"), a.count, a.under), 0.8, 0.8, 0.8, 1, 1, 1)
  local m = ns.mailTotals()
  tooltip:AddDoubleLine(L("In the mail"), string.format(L("%d mails, %s"), m.mails, ns.ownMoney(m.money)), 0.8, 0.8, 0.8, 1, 1, 1)
  if m.expiring > 0 then tooltip:AddLine("|cffe05050" .. string.format(L("%d mails run out soon"), m.expiring) .. "|r") end
  tooltip:AddLine(L("Click: open. Right-click: mail. Drag: move."), 0.6, 0.6, 0.6, true)
end

local function build()
  if button or not Minimap or not CreateFrame then return end
  button = CreateFrame("Button", "GoldCandleMinimapButton", Minimap)
  button:SetSize(31, 31)
  button:SetFrameStrata("MEDIUM")
  button:SetFrameLevel(8)
  button:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  button:RegisterForDrag("LeftButton")
  local icon = button:CreateTexture(nil, "BACKGROUND")
  icon:SetSize(20, 20)
  icon:SetPoint("CENTER", 0, 1)
  icon:SetTexture("Interface\\AddOns\\GoldCandle\\Media\\Logo")
  local border = button:CreateTexture(nil, "OVERLAY")
  border:SetSize(53, 53)
  border:SetPoint("TOPLEFT")
  border:SetTexture("Interface\\Minimap\\MiniMap-TrackingBorder")
  button:SetHighlightTexture("Interface\\Minimap\\UI-Minimap-ZoomButton-Highlight")
  button:SetScript("OnClick", function(_, which)
    if which == "RightButton" then ns.openView("mail") else ns.toggleWindow() end
  end)
  button:SetScript("OnDragStart", function(self)
    self:SetScript("OnUpdate", function()
      local mx, my = Minimap:GetCenter()
      local cx, cy = GetCursorPosition()
      local scale = Minimap:GetEffectiveScale()
      if not (mx and cx and scale and scale > 0) then return end
      ns.db().settings.minimapAngle = math.floor(math.deg((math.atan2 or math.atan)(cy / scale - my, cx / scale - mx)) + 0.5) % 360
      place()
    end)
  end)
  button:SetScript("OnDragStop", function(self) self:SetScript("OnUpdate", nil) end)
  button:SetScript("OnEnter", function(self)
    if ns.inCombat() or not GameTooltip then return end
    GameTooltip:SetOwner(self, "ANCHOR_LEFT")
    pcall(ns.minimapTooltip, GameTooltip)
    GameTooltip:Show()
  end)
  button:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  place()
end

function ns.updateMinimapButton()
  if ns.switchOn("minimap", true) then
    build()
    if button then button:Show() end
  elseif button then
    button:Hide()
  end
end

ns.on("PLAYER_LOGIN", function() ns.updateMinimapButton() end)
