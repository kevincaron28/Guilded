function GetGuildInfo() return "Pull Before Ready", MEMBER and "Raider" or "Officer", MEMBER and 4 or 1 end
MOCK_UNITS = { player = { name = "Nora Lightwell", class = "PALADIN", level = 60, buffs = {} } }
function GetInventoryItemLink() return nil end
function GetInventoryItemDurability() return nil end
function UnitIsPlayer() return true end
function UnitLevel() return 60 end
function GetServerTime() return NOW end
time = function(t) if t then return os.time(t) end return NOW end
RAID_CLASS_COLORS = {}
for class, c in pairs({ WARRIOR = "c69b6d", PALADIN = "f48cba", HUNTER = "aad372", ROGUE = "fff468", PRIEST = "ffffff", SHAMAN = "0070dd", MAGE = "3fc7eb", WARLOCK = "8788ee", DRUID = "ff7c0a" }) do
  local r, g, b = tonumber(c:sub(1, 2), 16) / 255, tonumber(c:sub(3, 4), 16) / 255, tonumber(c:sub(5, 6), 16) / 255
  RAID_CLASS_COLORS[class] = { r = r, g = g, b = b, colorStr = "ff" .. c }
end
LOCALIZED_CLASS_NAMES_MALE = { WARRIOR = "Warrior", PALADIN = "Paladin", HUNTER = "Hunter", ROGUE = "Rogue", PRIEST = "Priest", SHAMAN = "Shaman", MAGE = "Mage", WARLOCK = "Warlock", DRUID = "Druid" }
local ranks = { "Officer", "Veteran", "Raider", "Member" }
local zones = { "Ironforge", "Blackrock Mountain", "Winterspring", "Eastern Plaguelands", "Stormwind City", "Tanaris" }
if not EMPTY then
  function GetNumGuildMembers() local on = 0; for _, r in ipairs(ROSTER) do if r[4] then on = on + 1 end end; return #ROSTER, on, on end
  function GetGuildRosterInfo(i)
    local r = ROSTER[i]; if not r then return nil end
    return r[1], ranks[r[5]] , r[5], r[3], LOCALIZED_CLASS_NAMES_MALE[r[2]], zones[i % #zones + 1], "", "", r[4], 0, r[2]
  end
  function GetGuildRosterLastOnline(i) return 0, 0, i % 5, i % 23 end
end
function InCombatLockdown() return false end
function IsInGuild() return true end
function IsInRaid() return true end
function IsInGroup() return true end
MOCK_GROUP_SIZE = 10
function GetNumGroupMembers() return MOCK_GROUP_SIZE end
function GetRealmName() return "Everlook" end
GuildControlGetNumRanks = function() return 5 end
GuildControlGetRankName = function(i) return ({ "Guild Master", "Officer", "Veteran", "Raider", "Member" })[i] end
for i = 1, 10 do MOCK_UNITS["raid" .. i] = { name = ROSTER[i][1], class = ROSTER[i][2], level = ROSTER[i][3], buffs = {} } end
function UnitExists(unit) return MOCK_UNITS[unit] ~= nil end
function UnitIsConnected() return true end
function UnitLevel(unit) return MOCK_UNITS[unit] and MOCK_UNITS[unit].level or 60 end
function UnitClass(unit) local c = MOCK_UNITS[unit] and MOCK_UNITS[unit].class or "PALADIN"; return LOCALIZED_CLASS_NAMES_MALE[c], c end
