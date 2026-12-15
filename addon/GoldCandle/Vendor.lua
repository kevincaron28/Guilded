-- Vendor: a Sell junk button on the merchant window (grey items, up to 12 a click so the
-- merchant's buyback can still undo all of it), sold by itself on arrival when that switch is on.
local _, ns = ...
local L = ns.L
local BUYBACK = 12

local function number(v, lo) return not ns.secret(v) and type(v) == "number" and v >= (lo or 0) and v < math.huge end

-- Grey items in the bags that a merchant pays for: { bag, slot, id, count, value }.
function ns.junkInBags()
  local out = {}
  if not (C_Container and C_Container.GetContainerNumSlots and C_Container.GetContainerItemInfo) then return out end
  for bag = 0, 4 do
    local ok, slots = pcall(C_Container.GetContainerNumSlots, bag)
    for slot = 1, ok and number(slots) and slots or 0 do
      local okInfo, info = pcall(C_Container.GetContainerItemInfo, bag, slot)
      if okInfo and type(info) == "table" and info.quality == 0 and not info.hasNoValue and not info.isLocked then
        local id = ns.itemID(info.itemID or info.hyperlink)
        local count = number(info.stackCount, 1) and info.stackCount or 1
        local each = id and ns.vendorSell(id) or 0
        if id and each > 0 then out[#out + 1] = { bag = bag, slot = slot, id = id, count = count, value = each * count } end
      end
    end
  end
  return out
end

function ns.junkValue()
  local total, n = 0, 0
  for _, j in ipairs(ns.junkInBags()) do total = total + j.value; n = n + 1 end
  return total, n
end

-- Sells up to 12 grey stacks; returns how many and for how much.
function ns.sellJunk()
  -- Away from a merchant, "using" a grey item would not sell it, so nothing happens then.
  if ns.inCombat() or not (MerchantFrame and MerchantFrame.IsShown and MerchantFrame:IsShown()) then return 0, 0 end
  local use = C_Container and C_Container.UseContainerItem or UseContainerItem
  if not use then return 0, 0 end
  local sold, value = 0, 0
  for _, j in ipairs(ns.junkInBags()) do
    if sold >= BUYBACK then break end
    use(j.bag, j.slot)
    sold, value = sold + 1, value + j.value
  end
  if sold > 0 then ns.tell(string.format(L("Sold %d junk items for %s."), sold, ns.money(value))) end
  return sold, value
end

local button
local function update()
  if not button then return end
  local total, n = ns.junkValue()
  button:SetEnabled(n > 0)
  button:SetText(n > 0 and string.format(L("Sell junk (%s)"), ns.money(total, true)) or L("No junk"))
end

ns.on("MERCHANT_SHOW", function()
  local parent = MerchantFrame
  if parent and not button then
    button = CreateFrame("Button", "GoldCandleSellJunk", parent, "UIPanelButtonTemplate")
    button:SetSize(150, 22)
    button:SetPoint("TOPRIGHT", parent, "BOTTOMRIGHT", 0, -2)
    button:SetScript("OnClick", function() ns.sellJunk(); ns.after(0.6, update) end)
    button:SetScript("OnEnter", function(self)
      if not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_BOTTOM")
      GameTooltip:AddLine("|cffd4b038GoldCandle|r")
      GameTooltip:AddLine(L("Sells grey items, 12 a click: the merchant's Buyback tab can still take any of them back."), 1, 1, 1, true)
      GameTooltip:Show()
    end)
    button:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  end
  if button then button:Show() end
  update()
  if ns.switchOn("autoJunk", false) then ns.after(0.3, function() ns.sellJunk(); ns.after(0.6, update) end) end
end)
ns.on("BAG_UPDATE_DELAYED", function() if button and button:IsShown() == true then update() end end)
