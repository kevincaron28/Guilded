-- Streamer mode (roadmap, 16 December 2026: Kevin, "a streamer mode in game addon that hides confidential stats").
--
-- One switch, saved for the whole account (settings.streamerMode in GuildedDB), that keeps private details off the
-- screen while you stream or record. It changes only what Guilded SHOWS: nothing it saves, syncs or uploads changes.
--
--   /guilded streamer                    turn it on or off (the same as the box in Settings > General > Streaming)
--   /guilded streamer on | off | status  set it, or list what it hides
--   /guilded streamer hide <part> on|off choose what it hides (parts below)
--   /guilded streamer badge on | off     the small "Streamer mode" line at the top of the screen
--
-- What it hides while on (each part can be turned off; "standing" is off unless you turn it on):
--   gold      gold amounts: the guild bank's gold, and any gold amount in Guilded's chat lines
--   discord   your Discord name ("Linked to Discord as ...") and Discord IDs
--   enemies   the guild's enemy list (members only): the names in /guilded enemies and every note.
--             The "on the guild's enemy list" mark on a player you see stays, without the note.
--   ids       character IDs (GUIDs) and other long numbers that point to your account or realm
--   diag      problem reports (/guilded diag and the live [Diagnostic] lines): who you are, whispers, names
--   standing  your own loot standing (PR and rank) in item tooltips
--
-- Where it is applied: every Guilded chat line (Core.lua's message, so the Guilded chat tab too), the places that
-- show these values in windows and tooltips (Modules/CompanionLink.lua, GuildBank.lua, EnemyList.lua, Tooltip.lua),
-- and copy boxes: a copy box holding a hidden value shows no text, and Ctrl+A then Ctrl+C still copies all of it.
-- Outside Guilded (SM7): GoldCandle reads the switch through GuildedAPI.IsStreamerMode("gold") and masks your gold and
-- profit; the companion window reads it from the saved file and leaves out your Discord name and account details.
local addonName, ns = ...
ns = ns or {}

local streamer = {}
ns.streamer = streamer

streamer.MASK = "***"
-- Order of the parts in lists and the settings page.
streamer.PARTS = { "gold", "discord", "enemies", "ids", "diag", "standing" }
-- On by default while streamer mode is on (standing is opt-in).
streamer.DEFAULT = { gold = true, discord = true, enemies = true, ids = true, diag = true, standing = false }
streamer.LABEL = {
  gold = "Gold amounts",
  discord = "My Discord name and Discord IDs",
  enemies = "The guild's enemy list and its notes",
  ids = "Character IDs and other account numbers",
  diag = "Problem reports (/guilded diag)",
  standing = "My loot standing (PR) in item tooltips",
}

local function L(text) return ns.L and ns.L(text) or text end
local function settings() return ns.getSettings and ns.getSettings() end
local function secret(value) return ns.isSecret and ns.isSecret(value) or false end

function streamer.on()
  local s = settings()
  return s ~= nil and s.streamerMode == true
end

function streamer.knownPart(part) return streamer.DEFAULT[part] ~= nil end

-- Whether this part is hidden when streamer mode is on (the member's choice, else the default).
function streamer.partOn(part)
  local s = settings()
  local chosen = nil
  if s and type(s.streamerHide) == "table" then chosen = s.streamerHide[part] end
  if chosen == nil then return streamer.DEFAULT[part] == true end
  return chosen == true
end

-- True when streamer mode is on and hides this part now.
function streamer.hides(part)
  return streamer.on() and streamer.partOn(part)
end

-- The value, or the mask while this part is hidden.
function streamer.value(part, text)
  if streamer.hides(part) then return streamer.MASK end
  return text
end

-- Patterns for text that is already written out (chat lines, copy boxes). Kept to shapes that are only ever these
-- values: a gold amount ("12g 34s 56c", "1,200g", "300 gold", the game's coin icons), a Discord ID (17 to 20 digits),
-- a character GUID ("Player-1234-0ABC1234"). Colour codes and item links never match (their digits follow a letter
-- or a colon and never end in g).
local SNOWFLAKE = "%f[%w]" .. string.rep("%d", 17) .. "%d*%f[%W]"
local function scrubGold(text)
  text = string.gsub(text, "([%d,%.]+)(%s*|T[^|]*MoneyFrame[^|]*|t)", streamer.MASK .. "%2")
  text = string.gsub(text, "%f[%w]%d[%d,%.]*g %d+s %d+c%f[%W]", streamer.MASK)
  text = string.gsub(text, "%f[%w]%d[%d,%.]*g%f[%W]", streamer.MASK .. "g")
  text = string.gsub(text, "%f[%w]%d[%d,%.]*(%s+[Gg]old)%f[%W]", streamer.MASK .. "%1")
  return text
end

-- A line with the hidden parts masked (unchanged while streamer mode is off).
function streamer.scrub(text)
  if type(text) ~= "string" or secret(text) or not streamer.on() then return text end
  if streamer.partOn("gold") then text = scrubGold(text) end
  if streamer.partOn("discord") or streamer.partOn("ids") then text = string.gsub(text, SNOWFLAKE, streamer.MASK) end
  if streamer.partOn("ids") then text = string.gsub(text, "Player%-%d+%-%x+", "Player-" .. streamer.MASK) end
  return text
end

-- True when this text holds something streamer mode hides right now.
function streamer.hidesText(text)
  return streamer.on() and type(text) == "string" and not secret(text) and streamer.scrub(text) ~= text
end

-- A copy box (Core.lua's showCopyText): while its text holds a hidden value, the text is drawn invisible and a line
-- says why; selecting and copying still work, so the member can paste it off stream.
streamer.COPY_HINT = "Hidden for streaming. Ctrl+A, then Ctrl+C still copies it."
function streamer.styleCopyBox(box, text, hintString)
  if not box then return false end
  local hide = streamer.hidesText(text)
  if box.SetTextColor then
    if not box.guildedStreamerColor and box.GetTextColor then
      local r, g, b = box:GetTextColor()
      if type(r) == "number" then box.guildedStreamerColor = { r, g, b } end
    end
    local c = box.guildedStreamerColor or { 1, 1, 1 }
    box:SetTextColor(c[1], c[2], c[3], hide and 0 or 1)
  end
  if hintString and hintString.SetText then
    hintString:SetText(hide and L(streamer.COPY_HINT) or "")
    if hide and hintString.Show then hintString:Show() elseif not hide and hintString.Hide then hintString:Hide() end
  end
  return hide
end

-- ---------------------------------------------------------------------
-- The on-screen line ("Streamer mode") while it is on
-- ---------------------------------------------------------------------

function streamer.badgeOn()
  local s = settings()
  return not (s and s.streamerBadge == false)
end

local badge
function streamer.refreshBadge()
  local show = streamer.on() and streamer.badgeOn()
  if show and not badge and CreateFrame then
    badge = CreateFrame("Frame", "GuildedStreamerBadge", UIParent)
    badge:SetSize(220, 18)
    badge:SetPoint("TOP", UIParent, "TOP", 0, -2)
    badge:SetFrameStrata("HIGH")
    if badge.EnableMouse then badge:EnableMouse(false) end
    badge.text = badge:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
    badge.text:SetPoint("CENTER")
  end
  if badge then
    if show then
      badge.text:SetText("|cffd4af37Guilded|r " .. L("streamer mode: private info hidden"))
      badge:Show()
    else
      badge:Hide()
    end
  end
  streamer.badgeShown = show and true or false
  return streamer.badgeShown
end

-- ---------------------------------------------------------------------
-- Turning it on and off
-- ---------------------------------------------------------------------

local function onOff(value) return value and L("on") or L("off") end

function streamer.hiddenLabels()
  local list = {}
  for _, part in ipairs(streamer.PARTS) do
    if streamer.partOn(part) then list[#list + 1] = L(streamer.LABEL[part]) end
  end
  return list
end

function streamer.set(on)
  local s = settings()
  if not s then return false end
  s.streamerMode = on and true or nil
  streamer.refreshBadge()
  if ns.onStreamerModeChanged then pcall(ns.onStreamerModeChanged, streamer.on()) end
  return true
end

function streamer.setPart(part, on)
  local s = settings()
  if not s or not streamer.knownPart(part) then return false end
  s.streamerHide = type(s.streamerHide) == "table" and s.streamerHide or {}
  -- Saved only when it differs from the default, so a later default change still reaches untouched parts.
  if (on and true or false) == (streamer.DEFAULT[part] == true) then s.streamerHide[part] = nil
  elseif on then s.streamerHide[part] = true
  else s.streamerHide[part] = false end
  if next(s.streamerHide) == nil then s.streamerHide = nil end
  return true
end

function streamer.setBadge(on)
  local s = settings()
  if not s then return false end
  if on then s.streamerBadge = nil else s.streamerBadge = false end
  streamer.refreshBadge()
  return true
end

local function say(text) if ns.message then ns.message(text) end end

local function status()
  if streamer.on() then
    say(L("Streamer mode is on. Hidden:") .. " " .. table.concat(streamer.hiddenLabels(), ", ") .. ".")
  else
    say(L("Streamer mode is off: Guilded shows everything."))
  end
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["streamer"] = function(args)
  args = args or {}
  local what = string.lower(args[1] or "")
  if not settings() then return end
  if what == "" or what == "toggle" then
    streamer.set(not streamer.on())
    status()
  elseif what == "on" or what == "off" then
    streamer.set(what == "on")
    status()
  elseif what == "status" then
    status()
    if not streamer.on() then say(L("While on, it hides:") .. " " .. table.concat(streamer.hiddenLabels(), ", ") .. ".") end
  elseif what == "hide" then
    local part, value = string.lower(args[2] or ""), string.lower(args[3] or "")
    if not streamer.knownPart(part) or (value ~= "on" and value ~= "off") then
      say(L("Usage: /guilded streamer hide gold | discord | enemies | ids | diag | standing on | off"))
      return
    end
    streamer.setPart(part, value == "on")
    say(string.format(L("Streamer mode hides %s: %s."), L(streamer.LABEL[part]), onOff(value == "on")))
  elseif what == "badge" and (string.lower(args[2] or "") == "on" or string.lower(args[2] or "") == "off") then
    local on = string.lower(args[2]) == "on"
    streamer.setBadge(on)
    say(string.format(L("Streamer mode line at the top of the screen: %s."), onOff(on)))
  else
    say(L("/guilded streamer - turn streamer mode on or off; on | off | status; hide <part> on | off; badge on | off"))
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded streamer - streamer mode on or off: hides gold, your Discord name, the enemy list, IDs and problem reports on screen; status | hide <part> on|off | badge on|off")

-- The line comes back with the saved setting after a login or /reload.
if CreateFrame then
  local frame = CreateFrame("Frame")
  frame:RegisterEvent("PLAYER_LOGIN")
  frame:SetScript("OnEvent", function()
    pcall(streamer.refreshBadge)
  end)
end
