local _, ns = ...
local L = ns.L

-- Pasted shopping lists (GL1, 26 December 2026): one line of text, copied from the GoldCandle app, becomes a shopping
-- list. The format is GC1, described in docs/GOLDCANDLE_LIST_FORMAT.md:
--   GC1;Tailoring 1 to 75;2589x120@35;30001x1@5000;#2
-- (name; item x units @ most copper per unit; # how many items). A line that does not fit is refused whole, with the
-- reason: nothing is guessed. A pasted list wants a fixed number of units, less what your characters hold when you paste
-- it; what you buy through it is counted (`got`), so it stops at the number wanted however often it is run.

local MAX_BYTES, MAX_ITEMS, MAX_NAME, MAX_UNITS, MAX_EACH = 8000, 200, 40, 10000, 100000000000

local function trim(s) return (s:gsub("^%s+", ""):gsub("%s+$", "")) end
-- Characters, not bytes: a UTF-8 character's later bytes do not count.
local function letters(s) return #(s:gsub("[\128-\191]", "")) end
local function whole(digits, max)
  if #digits > 12 then return nil end
  local n = tonumber(digits)
  return n and n >= 1 and n <= max and n or nil
end

local function goodName(name) return name ~= "" and letters(name) <= MAX_NAME and not name:find("[%c|;]") and name:sub(1, 1) ~= "#" end

-- { name, items = { { id, qty, max }, ... } } in the line's order, or nil and why not.
function ns.readList(line)
  if type(line) ~= "string" or ns.secret(line) then return nil, L("Paste the line copied from the GoldCandle app.") end
  -- Phones and browsers add spaces, line breaks and invisible characters around what they copy.
  line = trim((line:gsub("\194\160", " "):gsub("\226\128\139", ""):gsub("\239\187\191", "")))
  if line == "" then return nil, L("Paste the line copied from the GoldCandle app.") end
  if #line > MAX_BYTES then return nil, L("This list is too long to read.") end
  local parts = {}
  for part in (line .. ";"):gmatch("([^;]*);") do parts[#parts + 1] = trim(part) end
  if parts[#parts] == "" then parts[#parts] = nil end
  if parts[1] ~= "GC1" then
    if (parts[1] or ""):match("^GC%d+$") then return nil, L("This list needs a newer GoldCandle addon.") end
    return nil, L("This is not a GoldCandle list. Copy it again in the app: it starts with GC1.")
  end
  local count = #parts >= 3 and parts[#parts]:match("^#(%d+)$")
  if not count or tonumber(count) ~= #parts - 3 then return nil, L("The list is cut short. Copy it again and paste the whole line.") end
  local function unreadable(part) return nil, string.format(L("Can't read \"%s\" in this list, so nothing was kept."), (part:sub(1, 40):gsub("[|%c]", "?"))) end
  if not goodName(parts[2]) then return unreadable(parts[2]) end
  local out, seen = { name = parts[2], items = {} }, {}
  for i = 3, #parts - 1 do
    local id, qty, max = parts[i]:match("^(%d+)x(%d+)@(%d+)$")
    id, qty, max = id and whole(id, 100000000), qty and whole(qty, MAX_UNITS), max and whole(max, MAX_EACH)
    if not (id and qty and max) then return unreadable(parts[i]) end
    if seen[id] then return nil, string.format(L("%s is in this list twice, so nothing was kept."), ns.itemName(id)) end
    local exists = C_Item and C_Item.DoesItemExistByID
    if exists then
      local ok, there = pcall(exists, id)
      if ok and there == false then return nil, string.format(L("Item %d is not in this game, so nothing was kept."), id) end
    end
    seen[id] = true
    out.items[#out.items + 1] = { id = id, qty = qty, max = max }
  end
  if #out.items == 0 then return nil, L("This list is empty.") end
  if #out.items > MAX_ITEMS then return nil, L("This list is too long to read.") end
  return out
end

-- The line for a list { name, items }: what readList reads back.
function ns.writeList(list)
  local parts = { "GC1", list.name }
  for _, item in ipairs(list.items) do parts[#parts + 1] = string.format("%dx%d@%d", item.id, item.qty, item.max) end
  parts[#parts + 1] = "#" .. #list.items
  return table.concat(parts, ";")
end

-- A recipe item this character has already learned.
local function learned(id)
  local key = ns.recipeItemKey and ns.recipeItemKey(id)
  for _, p in pairs(key and type(ns.char().prof) == "table" and ns.char().prof or {}) do
    if type(p) == "table" and type(p.known) == "table" and p.known[key] then return true end
  end
  return false
end

-- What pasting a list would keep: every item with `held` (units you have already) and `left` (units to buy), and the
-- totals { left = units, items = items still to buy, cost = the most it can cost, held = items you have enough of }.
function ns.listPlan(list)
  local rows, t = {}, { left = 0, items = 0, cost = 0, held = 0 }
  for _, item in ipairs(list.items) do
    ns.itemInfo(item.id) -- asks the game for an item it has not loaded, so its name is there when the search starts
    local held = learned(item.id) and item.qty or math.min(item.qty, (ns.holdings(item.id, "house")))
    local left = item.qty - held
    rows[#rows + 1] = { id = item.id, qty = item.qty, max = item.max, held = held, left = left }
    if left > 0 then t.left, t.items, t.cost = t.left + left, t.items + 1, t.cost + left * item.max else t.held = t.held + 1 end
  end
  return rows, t
end

-- Keeps a list read by ns.readList, in place of one with the same name. Returns its name and the plan's totals.
function ns.saveList(list)
  local rows, totals = ns.listPlan(list)
  local kept = {}
  for _, row in ipairs(rows) do kept[row.id] = { max = row.max, qty = row.qty, held = row.held, got = 0, once = true } end
  local old = ns.findList(list.name)
  if old then ns.shoppingLists()[old] = nil end
  ns.shoppingLists()[list.name] = kept
  return list.name, totals
end

-- Units an entry still wants. A list typed with /gc list wants its number every time it is run.
function ns.listLeft(entry, id)
  if entry.once and learned(id) then return 0 end
  if entry.once then return math.max(0, (entry.qty or 0) - (entry.held or 0) - (entry.got or 0)) end
  return entry.qty or 200
end

-- A purchase through a list (Auction.lua).
function ns.listBought(name, id, qty)
  local list = ns.shoppingLists()[name]
  local entry = type(list) == "table" and list[id]
  if type(entry) == "table" and entry.once then entry.got = (entry.got or 0) + qty end
  if ns.sniper then ns.sniper.targets = ns.sniperTargets() end
end

-- Runs a list at the house. Returns false when nothing is left to buy.
function ns.runList(name)
  if not ns.ahOpen then ns.tell(L("Open the auction house to buy.")); return false end
  local list, key = ns.listShop(name)
  if not list then ns.tell(L("No list with that name.")); return false end
  if not next(list) then ns.tell(string.format(L("Shopping list %s: nothing left to buy."), key)); return false end
  ns.startShop(list)
  if ns.selectView then ns.selectView("shop") end
  return true
end
