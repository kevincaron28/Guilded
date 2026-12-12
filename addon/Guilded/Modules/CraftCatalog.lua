-- Crafting orders browser data (12 December 2026, docs/plans/CRAFTING_ORDERS_BROWSE.md): every recipe the game has, in an
-- Auction House style category tree (Weapons, Armor by type and slot, Consumables, Enchants by slot, Bags, Trade goods,
-- Miscellaneous), with what the guild knows about each one (crafters, online now, you). The Crafting page's Request sub-tab
-- (CraftOrders.lua) draws it: categories on the left, a results table on the right, the order form once a recipe is picked.
--
-- The tree and each recipe's quality, required level and English name ship in Data/Reagents.lua (catalog), generated from the
-- client's own tables by scripts/extract-recipe-catalog.mjs and scripts/build-reagents.mjs. Recipes a guildmate shared that the
-- shipped list does not have (a newer game build) go in Miscellaneous > Other. Pure Lua, no frames: safe in combat.
local addonName, ns = ...
ns = ns or {}

local catalog = {}
ns.craftCatalog = catalog

local function L(text) return ns.L and ns.L(text) or text end

-- Item quality colours (poor .. legendary), the colours the game itself uses.
catalog.QUALITY = { [0] = "ff9d9d9d", [1] = "ffffffff", [2] = "ff1eff00", [3] = "ff0070dd", [4] = "ffa335ee", [5] = "ffff8000" }
catalog.SORTS = { "name", "level", "crafters", "online" }

local function data()
  local shipped = ns.reagentData and ns.reagentData.catalog
  return type(shipped) == "table" and type(shipped.items) == "table" and shipped or nil
end
catalog.data = data

local paths, pathsOf   -- [i] = { "Armor", "Plate", "Chest" }, parsed once per shipped list
local function categoryPaths()
  local d = data()
  if paths and pathsOf == d then return paths end
  paths, pathsOf = {}, d
  for i, text in ipairs(d and d.categories or {}) do
    local parts = {}
    for part in string.gmatch(text, "[^/]+") do parts[#parts + 1] = part end
    paths[i] = parts
  end
  return paths
end

local OTHER = "Miscellaneous/Other"
-- The category id ("Armor/Plate/Chest") of a category index; unknown recipes are Miscellaneous > Other.
function catalog.categoryId(index)
  local parts = categoryPaths()[tonumber(index) or 0]
  return parts and table.concat(parts, "/") or OTHER
end

-- "Armor > Plate > Chest" in the player's language.
function catalog.categoryLabel(id)
  local shown = {}
  for part in string.gmatch(tostring(id or ""), "[^/]+") do shown[#shown + 1] = L(part) end
  return table.concat(shown, " > ")
end

local localNames = {}   -- [key] = this client's name, once the game has told us
local english
local function englishClient()
  if english == nil then english = not (GetLocale and type(GetLocale()) == "string" and not string.find(GetLocale(), "^en")) end
  return english
end
-- The recipe's name in this client's language when the game knows it, else the English name it shipped with. On an English
-- client the shipped name is already right. `cachedOnly`: never make the game fetch an item it has not loaded (a search runs
-- over every recipe; only the rows drawn ask the game).
function catalog.localName(entry, cachedOnly)
  if not entry then return nil end
  local key = tonumber(entry.key)
  local cached = key and localNames[key]
  if cached then return cached end
  if englishClient() and entry.name and entry.name ~= "" then return entry.name end
  if cachedOnly and key and key > 0 and C_Item and C_Item.IsItemDataCachedByID then
    local ok, loaded = pcall(C_Item.IsItemDataCachedByID, key)
    if not (ok and loaded) then return entry.name end
  elseif cachedOnly and key and key > 0 then
    return entry.name
  end
  local name
  if key and key ~= 0 then
    pcall(function()
      if key > 0 then
        if C_Item and C_Item.GetItemNameByID then name = C_Item.GetItemNameByID(key) end
        if (not name or name == "") and ns.util and ns.util.getItemInfo then name = ns.util.getItemInfo(key) end
      else
        if C_Spell and C_Spell.GetSpellName then name = C_Spell.GetSpellName(-key) end
        if (not name or name == "") and ns.util and ns.util.getSpellName then name = ns.util.getSpellName(-key) end
      end
    end)
  end
  if type(name) == "string" and name ~= "" then localNames[key] = name; return name end
  return entry.name
end

-- What the guild knows, per recipe key: { crafters = n (you included), online = n (guildmates online now, not you), mine = bool,
-- prof = "Tailoring", name = "..." }. Read from the shared recipe book (Recipes.lua).
function catalog.guildIndex()
  local index = {}
  local groups = ns.recipes and ns.recipes.browse and ns.recipes.browse() or {}
  for _, group in ipairs(groups) do
    for _, entry in ipairs(group.entries or {}) do
      local key = tonumber(entry.key)
      if key then
        local row = index[key]
        if not row then row = { crafters = 0, online = 0, prof = group.profession, name = entry.name }; index[key] = row end
        row.crafters = row.crafters + (entry.crafters or 0)
        row.online = row.online + (entry.online or 0)
      end
    end
  end
  local book = ns.recipes and ns.recipes.book and ns.recipes.book()
  local me = ns.playerName and ns.playerName()
  for _, entry in pairs(book and me and book.people[me] or {}) do
    for _, key in ipairs(type(entry) == "table" and entry.keys or {}) do
      if index[key] then index[key].mine = true end
    end
  end
  return index
end

local function professionName(d, index)
  return d and d.professions and d.professions[tonumber(index) or 0] or nil
end

-- Every recipe as a browser row: { key, name, cat (id), prof, quality, level, crafters, online, mine }. `index` is guildIndex().
function catalog.entries(index)
  index = index or catalog.guildIndex()
  local list, seen = {}, {}
  local d = data()
  for key, row in pairs(d and d.items or {}) do
    local guild = index[key]
    seen[key] = true
    list[#list + 1] = { key = key, name = row[5] ~= "" and row[5] or (guild and guild.name) or tostring(key), cat = catalog.categoryId(row[1]),
      prof = professionName(d, row[2]) or (guild and guild.prof), quality = row[3] or 1, level = row[4] or 0,
      crafters = guild and guild.crafters or 0, online = guild and guild.online or 0, mine = guild and guild.mine or false }
  end
  for key, guild in pairs(index) do
    if not seen[key] then
      list[#list + 1] = { key = key, name = guild.name or tostring(key), cat = OTHER, prof = guild.prof, quality = 1, level = 0,
        crafters = guild.crafters, online = guild.online, mine = guild.mine or false }
    end
  end
  return list
end

-- A typed query as its words (lower case), or the one recipe key a shift-clicked link or a typed id names.
function catalog.parseQuery(query)
  local text = string.match(tostring(query or ""), "^%s*(.-)%s*$") or ""
  if #text < 2 then return nil end
  local item = string.match(text, "|Hitem:(%d+)") or string.match(text, "^item:(%d+)")
  local enchant = string.match(text, "|Henchant:(%d+)") or string.match(text, "|Hspell:(%d+)")
  if item then return { key = tonumber(item) } end
  if enchant then return { key = -tonumber(enchant) } end
  if string.match(text, "^%d+$") then return { key = tonumber(text) } end
  local words = {}
  for word in string.gmatch(string.lower(string.match(text, "%[(.-)%]") or text), "%S+") do words[#words + 1] = word end
  if #words == 0 then return nil end
  return { words = words, text = string.lower(string.match(text, "%[(.-)%]") or text) }
end

-- 0 exact, 1 starts with the text, 2 a word starts with the first word typed, 3 contains every word; nil: no match.
local function rank(name, q)
  name = string.lower(tostring(name or ""))
  for _, word in ipairs(q.words) do if not string.find(name, word, 1, true) then return nil end end
  if name == q.text then return 0 end
  if string.sub(name, 1, #q.text) == q.text then return 1 end
  if string.find(" " .. name, "[%s%-%(]" .. string.gsub(q.words[1], "%p", "%%%0")) then return 2 end
  return 3
end

-- Does one entry pass the filters? `f` = { query (parsed), guildOnly, onlineOnly, profession, cat (id prefix) }.
-- Returns false, or true and the search rank.
function catalog.matches(entry, f)
  if f.guildOnly and entry.crafters <= 0 then return false end
  if f.onlineOnly and entry.online <= 0 then return false end
  if f.profession and entry.prof ~= f.profession then return false end
  if f.cat and entry.cat ~= f.cat and string.sub(entry.cat, 1, #f.cat + 1) ~= f.cat .. "/" then return false end
  local q = f.query
  if not q then return true, 9 end
  if q.key then return entry.key == q.key, 0 end
  local r = rank(entry.name, q)
  local here = catalog.localName(entry, true)
  if here ~= entry.name then local r2 = rank(here, q); if r2 and (not r or r2 < r) then r = r2 end end
  if not r then return false end
  return true, r
end

-- The results table: the entries that pass, sorted. `by` = name | level | crafters | online; a search ranks best matches first.
function catalog.results(entries, f, by, descending)
  local list, ranks = {}, {}
  for _, entry in ipairs(entries) do
    local ok, r = catalog.matches(entry, f)
    if ok then list[#list + 1] = entry; ranks[entry] = r end
  end
  local names = {}
  for _, entry in ipairs(list) do names[entry] = string.lower(catalog.localName(entry, true) or "") end
  table.sort(list, function(a, b)
    if f.query and ranks[a] ~= ranks[b] and (by or "name") == "name" then return ranks[a] < ranks[b] end
    local x, y
    if by == "level" then
      x, y = a.level, b.level
      -- No required level (a tool such as the Arclight Spanner): after every levelled recipe, whichever way the column sorts.
      if (x == 0) ~= (y == 0) then return y == 0 end
    elseif by == "crafters" then x, y = a.crafters, b.crafters
    elseif by == "online" then x, y = a.online, b.online end
    if x ~= nil and x ~= y then if descending then return x > y end return x < y end
    if names[a] ~= names[b] then
      if by == "name" or by == nil then if descending then return names[a] > names[b] end end
      return names[a] < names[b]
    end
    return a.key < b.key
  end)
  return list
end

-- The category tree for the left list, counting the entries that pass every filter but the category (so a search shows
-- where its matches are). Rows: { id = "Armor/Plate", label, depth (0..2), count, open, leaf }. Empty branches are left out.
-- `expanded[id]` opens a branch; the selected category's branch stays open.
function catalog.tree(entries, f, expanded, selected)
  local counts, order, children = {}, {}, {}
  local filter = { query = f.query, guildOnly = f.guildOnly, onlineOnly = f.onlineOnly, profession = f.profession }
  -- The shipped order of the categories first (Weapons, Armor, ...), Miscellaneous > Other last.
  local function add(id)
    if counts[id] then return end
    counts[id] = 0
    local parent = string.match(id, "^(.*)/[^/]+$")
    if parent then add(parent); children[parent] = children[parent] or {}; table.insert(children[parent], id)
    else order[#order + 1] = id end
  end
  for i = 1, #categoryPaths() do add(catalog.categoryId(i)) end
  add(OTHER)
  for _, entry in ipairs(entries) do
    if catalog.matches(entry, filter) then
      local id = entry.cat
      if not counts[id] then add(id) end
      while id do counts[id] = counts[id] + 1; id = string.match(id, "^(.*)/[^/]+$") end
    end
  end
  local rows = {}
  local function walk(id, depth)
    if counts[id] == 0 then return end
    local kids = children[id]
    local open = kids and (expanded[id] == true or (selected and string.sub(selected, 1, #id + 1) == id .. "/")) or false
    rows[#rows + 1] = { id = id, label = L(string.match(id, "([^/]+)$")), depth = depth, count = counts[id], open = open, leaf = kids == nil }
    if open then for _, kid in ipairs(kids) do walk(kid, depth + 1) end end
  end
  for _, id in ipairs(order) do walk(id, 0) end
  return rows
end

-- The professions any recipe has, A to Z (the profession filter's choices).
function catalog.professions(entries)
  local set, list = {}, {}
  for _, entry in ipairs(entries) do
    if entry.prof and not set[entry.prof] then set[entry.prof] = true; list[#list + 1] = entry.prof end
  end
  table.sort(list)
  return list
end

