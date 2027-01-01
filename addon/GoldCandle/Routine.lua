-- Routine: the daily run. One button (or the key binding) walks Cancel, Post and Buy in order:
-- each step scans by itself, the same key does every click, a finished step moves on to the
-- next, and the run ends with a summary that is kept.
local _, ns = ...
local L = ns.L

ns.ROUTINE_STEPS = { "cancel", "post", "buy" }
local MAX_RUNS = 60

ns.routine = nil

local function active() return ns.routine and not ns.routine.finished end
function ns.routineActive() return active() and true or false end
function ns.routineKind() return active() and ns.ROUTINE_STEPS[ns.routine.step] or nil end

local function startStep()
  local r = ns.routine
  local kind = ns.ROUTINE_STEPS[r.step]
  r.stepStarted = ns.now()
  r.waiting = nil
  if kind == "cancel" then ns.startCancel()
  elseif kind == "post" then ns.startPost()
  elseif kind == "buy" then ns.startBuy() end
  r.scan = ns.scan
  if ns.refresh then ns.refresh("routine") end
end

-- What a step did: rows done, their value and the expected profit.
local function tally(scan)
  local out = { done = 0, value = 0, profit = 0, skipped = 0, failed = 0 }
  for _, row in ipairs(scan and scan.rows or {}) do
    if row.state == "done" then
      out.done = out.done + 1
      out.value = out.value + (row.total or (row.price or 0) * (row.qty or 1))
      out.profit = out.profit + (row.profit or 0)
    elseif row.state == "skip" then out.skipped = out.skipped + 1
    elseif row.state == "failed" then out.failed = out.failed + 1 end
  end
  return out
end

local function finish()
  local r = ns.routine
  r.finished, r.ended = true, ns.now()
  local res = r.results
  local c, p, b = res.cancel or tally(nil), res.post or tally(nil), res.buy or tally(nil)
  local db = ns.db()
  db.runs = type(db.runs) == "table" and db.runs or {}
  table.insert(db.runs, { t = r.started, dur = r.ended - r.started, c = ns.charKey(), cancel = c.done, post = p.done, postValue = p.value, buy = b.done, spent = b.value, profit = b.profit })
  while #db.runs > MAX_RUNS do table.remove(db.runs, 1) end
  if ns.showRunCard then pcall(ns.showRunCard, db.runs[#db.runs]) end
  ns.tell(string.format(L("Daily run done in %s: cancelled %d, posted %d worth %s, bought %d for %s (expected profit %s)."),
    ns.duration(r.ended - r.started), c.done, p.done, ns.ownMoney(p.value, true), b.done, ns.ownMoney(b.value, true), ns.ownMoney(b.profit, true)))
  if ns.refresh then ns.refresh("routine") end
end

local function advance()
  local r = ns.routine
  r.results[ns.ROUTINE_STEPS[r.step]] = tally(r.scan)
  r.step = r.step + 1
  if r.step > #ns.ROUTINE_STEPS then return finish() end
  startStep()
end
ns.routineNextStep = function() if active() then advance() end end

function ns.startRoutine()
  if not ns.ahOpen then ns.tell(L("Open the auction house to start the daily run.")); return end
  ns.routine = { step = 1, started = ns.now(), results = {} }
  startStep()
end

function ns.stopRoutine()
  if not active() then return end
  if ns.scan and not ns.scan.finished then ns.stopScan() end
  ns.routine = nil
  if ns.refresh then ns.refresh("routine") end
end

-- True when the step's scan is finished and nothing is left to click.
local function stepDone()
  local r = ns.routine
  local scan = r.scan
  if not scan or ns.scan ~= scan then return true end
  if not scan.finished then return false end
  return ns.currentRow() == nil
end

-- Checked a few times a second: a finished step moves on by itself after a short pause, so the
-- last result can be seen.
local wait = 0
function ns.routineTick(elapsed)
  if not active() then return end
  if not ns.ahOpen then ns.routine = nil; return end
  if stepDone() then
    wait = wait + (elapsed or 0)
    if wait >= 0.8 then wait = 0; advance() end
  else
    wait = 0
  end
end

-- The one key: does the next click, or starts the run when there is nothing to click.
function ns.routineKey()
  if not ns.ahOpen then return end
  if ns.currentRow() then ns.nextAction(); return end
  if active() then
    if stepDone() then wait = 0; advance() end
    return
  end
  ns.startRoutine()
end

function ns.duration(seconds)
  seconds = math.max(0, math.floor(seconds or 0))
  if seconds < 60 then return seconds .. " s" end
  return math.floor(seconds / 60) .. " min " .. (seconds % 60) .. " s"
end

-- The Today page's numbers.
function ns.todayStats()
  local db = ns.db()
  local since = ns.now() - 86400
  local out = { totals = ns.flipTotals(since, nil) }
  out.lastRun = db.runs and db.runs[#db.runs] or nil
  out.mail = {}
  for key, c in pairs(db.chars) do if c.mailAt then out.mail[#out.mail + 1] = { key, c.mailAt } end end
  table.sort(out.mail, function(a, b) return a[2] > b[2] end)
  local dead, deadValue = 0, 0
  for _, s in ipairs(ns.stockList("dead")) do dead, deadValue = dead + 1, deadValue + s.value end
  out.dead, out.deadValue = dead, deadValue
  local ready, readyQty = 0, 0
  for id, f in pairs(ns.bagItems(function(id) return ns.groupOf(id) ~= nil end)) do ready, readyQty = ready + 1, readyQty + f.qty end
  out.ready, out.readyQty = ready, readyQty
  -- Before the auction house is opened, the list saved at the last visit (less what has run out since).
  if ns.ownedAuctions then out.auctions = #ns.ownedAuctions
  else
    local saved = ns.char().listings
    out.auctions = 0
    for _, a in ipairs(type(saved) == "table" and type(saved.list) == "table" and saved.list or {}) do
      if not a.exp or a.exp > ns.now() then out.auctions = out.auctions + 1 end
    end
  end
  out.fullScan = ns.house().lastFullScan
  return out
end
