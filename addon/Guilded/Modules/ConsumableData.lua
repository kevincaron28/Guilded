-- What counts as a flask, elixir, food or raid buff, by spell id. WoW Forever runs Classic content,
-- so these are the Classic aura ids (checked one by one against classicdb.ch on 10 December 2026).
--
-- Spell ids do not change with the game language, so a French, German or Spanish client is read
-- as reliably as an English one (buff names are only a fallback in Consumables.lua). Adding a new
-- flask or elixir after a patch is one number in a table.
local addonName, ns = ...
ns = ns or {}

local data = {}
ns.consumableData = data

local function set(list)
  local out = {}
  for _, id in ipairs(list) do out[id] = true end
  return out
end

-- Flask auras: Titans, Distilled Wisdom, Supreme Power, Chromatic Resistance, Petrification.
data.FLASK = set({ 17626, 17627, 17628, 17629, 17624 })

-- Elixirs and the other "one hour, drink it before the pull" buffs. A flask or one of these counts.
data.ELIXIR = set({
  17538, 11405, 17539, 11390, 11334, 11328, 17537, 3593, 11348, 11349, -- Mongoose, Giants, (Greater) Arcane, Agility, Brute Force, Fortitude, Defense
  24363, 11474, 26276, 7844, 21920, 11396, 24361, 11406,                -- Mageblood, Shadow/Fire/Frost Power, Intellect, Troll's Blood, Demonslaying
  24382, 24383, 24417,                                                  -- Zanza
  10667, 10669, 10668, 10692, 10693,                                    -- Blasted Lands: R.O.I.D.S., Scorpok, Lung Juice, Cerebral Cortex, Gizzard Gum
  17038, 16323, 16329, 22789, 25804,                                    -- Winterfall Firewater, Juju Power and Might, Gordok Grog, Rumsey Rum
})

-- Food buffs whose icon is not the usual "Well Fed" one (the icon below catches the rest).
data.FOOD = set({ 25661, 18192, 18194, 24799, 22730, 18125, 18141 })

-- Augment and vantus runes do not exist on WoW Forever: these stay empty and RUNES says so,
-- so the ready check neither asks for them nor shows their columns.
data.AUGMENT = {}
data.VANTUS = {}
data.RUNES = false

-- Every food gives the same "Well Fed" buff icon, and eating shows an eating icon,
-- so food is told apart by icon (a new food needs no update).
data.WELL_FED_ICONS = set({ 136000 })
data.EATING_ICONS = set({ 132805, 133950 })

-- Raid buffs come from Forever's catalog in Modules/RaidBuffCatalog.lua.
-- nil means no verified coverage catalog, not a fully buffed group.
function data.activeRaidBuffs()
  local edition = ns.util and ns.util.gameEdition()
  local catalog = ns.raidBuffCatalogs and ns.raidBuffCatalogs[edition]
  if catalog then return catalog.buffs end
  return nil
end

local buffCache = {}
function data.raidBuffKey(id, name)
  local edition = ns.util and ns.util.gameEdition()
  local buffs = data.activeRaidBuffs()
  if not buffs then return nil end
  local clock = GetTime and GetTime() or 0
  if buffCache.edition == edition and clock - buffCache.at < 30 then return buffCache.ids[id] or buffCache.names[name] end
  buffCache = { edition = edition, at = clock, ids = {}, names = {} }
  for _, buff in ipairs(buffs) do
    for _, spell in ipairs(buff.spells) do
      buffCache.ids[spell] = buff.key
      -- A ranked spell may have a new ID but the same localized base name.
      -- Only compare names actually supplied by this client, not English guesses.
      -- World-effect variants can mean "stored in Chronoboon", not active.
      -- Only the explicitly listed active aura IDs establish world-buff evidence.
      if buff.scope ~= "world" then
        local fn = C_Spell and C_Spell.GetSpellName or GetSpellInfo
        if type(fn) == "function" then
          local ok, known = pcall(fn, spell)
          if ok and not (ns.isSecret and ns.isSecret(known)) and type(known) == "string" then buffCache.names[known] = buff.key end
        end
      end
    end
  end
  return buffCache.ids[id] or buffCache.names[name]
end

-- Whether `id` is the best rank of its raid buff a level 60 caster has (true), a lower rank
-- (false), or unknown (nil: the buff has no rank list, or the id is not in the catalog).
function data.isBestRank(key, id)
  local buffs = data.activeRaidBuffs()
  if not buffs or not id then return nil end
  for _, buff in ipairs(buffs) do
    if buff.key == key then
      if not buff.best then return nil end
      for _, best in ipairs(buff.best) do if best == id then return true end end
      for _, spell in ipairs(buff.spells) do if spell == id then return false end end
      return nil
    end
  end
  return nil
end

-- Auras that are a mistake on the wrong player: Salvation on a tank, Righteous Fury on a
-- paladin who is not tanking, Aspect of the Pack left on in a raid (it dazes the group).
data.WARN = { [1038] = "salvation", [25895] = "salvation", [25780] = "fury", [13159] = "pack" }
