-- Copied from addon/Guilded/Modules/Dungeon.lua by scripts/build-dungeons-addon.mjs. Edit the original, then run npm run dungeons:sync.
-- Dungeon Challenge run tracker (roadmap D2).
--
-- Turns a guild group's dungeon run into one permanent record:
--   DETECTED  entered a 5-player dungeon (type "party")
--   STARTING  waiting for the first pull
--   ACTIVE    timer running (first combat, or /guilded dungeon start)
--   COMPLETED final boss killed (Encounter Journal) or /guilded dungeon complete
--   ABANDONED left for 15 minutes, group disbanded, or /guilded dungeon abandon
--   INVALID   marked unusable (e.g. zero duration)
--
-- Every addon user in the group tracks the run; one "recorder" (lowest
-- character name among addon users, so everyone agrees without talking)
-- announces the shared run id. Each player's own addon counts their own
-- deaths and shares the count after combat (addon messages can be blocked
-- mid-fight). Finished runs are shared with online officers in the guild so
-- the run reaches the bot even if no officer was in the group. Points are
-- NOT computed here: the bot applies its own rules to validated runs.
--
-- All WoW API access goes through ns.compat (Compat.lua). Everything is
-- saved in GuildedDB.dungeon on every change, so /reload, a disconnect,
-- or a crash resumes the run.
local addonName, ns = ...
ns = ns or {}

local PREFIX = "GuildedDgn"
local PROTOCOL_VERSION = 1
local SCHEMA_VERSION = 1
local ABANDON_AFTER_SECONDS = 15 * 60
local TICK_SECONDS = 30
-- (10.4.0) Maps that hold several dungeons behind one entrance: Blackrock Spire, Stratholme and Dire Maul, and Scarlet Monastery. A group
-- can finish one wing and walk on to the next without leaving, so on these maps a finished run does not close the map: the next pull is the
-- next wing's own run. A few seconds are left for the finished run's last events (a second kill event, a groupmate's END).
local WING_MAPS = { [189] = true, [229] = true, [329] = true, [429] = true }
local NEXT_WING_AFTER_SECONDS = 10
local CHUNK_BYTES = 200
-- (9.3.5) The game's text packing (C_EncodingUtil, as in LedgerSync.lua), or nil where this client has none.
local function packer()
  local E = C_EncodingUtil
  if not (E and E.CompressString and E.DecompressString and E.EncodeBase64 and E.DecodeBase64) then return nil end
  return E, Enum and Enum.CompressionMethod and Enum.CompressionMethod.Zlib
end
local KEEP_SYNCED_DAYS = 30

local compat = ns.compat
local dungeon = { addonUsers = {}, outbox = {}, incoming = {}, lastHello = 0, acked = {},
  stats = { acksSent = 0, acksHeard = 0, pruned = 0 } }
ns.dungeon = dungeon

local TERMINAL = { COMPLETED = true, ABANDONED = true, INVALID = true, ERROR = true }
-- (9.0) Guildmates' runs nobody's bot confirmed are dropped after this long (the bot takes
-- relayed runs up to 30 days old, so older copies can never reach it).
local KEEP_PEER_DAYS = 45
-- (9.5.3) Saved-file size (the owner's file held 1.5 MB of runs): at most MAX_RUNS stored runs, oldest first (confirmed copies, then
-- guildmates' unconfirmed ones, then our own unconfirmed ones last).
local MAX_RUNS = 300
local REPLAY_DAYS = 30
local REPLAY_RUNS = 10
-- The note a 9.1.3 bot gave an unsigned companion for a guildmate's run it refused (see markSynced).
local NOT_THIS_PC = "Not one of this PC's characters"

local function db()
  local root = ns.getDb and ns.getDb()
  if not root then return nil end
  root.dungeon = root.dungeon or {}
  local d = root.dungeon
  d.schema = d.schema or SCHEMA_VERSION
  d.runs = d.runs or {}
  return d
end

local function now() return compat.serverTime() end
local function me() return ns.playerName() end
-- Member-facing text through the locale table when it is loaded (Locale.lua comes before this file).
local function T(text) return ns.L and ns.L(text) or text end

-- ---------------------------------------------------------------------
-- Messaging (queued while in combat, spaced out)
-- ---------------------------------------------------------------------

local function groupChannel()
  return ns.util.groupChannel()
end

-- Held back while in combat (messages can be blocked mid-fight), then handed to the paced
-- queue in Util.lua.
local function flush()
  if compat.inCombat() then return end
  local queued = dungeon.outbox
  dungeon.outbox = {}
  for _, message in ipairs(queued) do
    local channel = message.channel == "GROUP" and groupChannel() or message.channel
    -- (9.0) Guild summaries wait until the player is outside: guild messages from inside an
    -- instance are unreliable, and nobody in the guild needs them before the group leaves.
    if channel then ns.comm.send(PREFIX, message.text, channel, message.target, nil, channel == "GUILD" and "hold-in-instance" or nil, message.onLost) end
  end
end

-- channel "GROUP" = party/raid at send time, or "GUILD".
local function send(text, channel, onLost, target)
  table.insert(dungeon.outbox, { text = text, channel = channel or "GROUP", onLost = onLost, target = target })
  flush()
end

-- ---------------------------------------------------------------------
-- Group, recorder, players
-- ---------------------------------------------------------------------

-- Lowest name among addon users in the group (including you).
local function electRecorder()
  local recorder = me()
  for _, member in ipairs(compat.groupMembers()) do
    if dungeon.addonUsers[member.name] and member.name < recorder then recorder = member.name end
  end
  return recorder
end

local function sayHello(force)
  if not compat.inGroup() then return end
  if not force and now() - dungeon.lastHello < 10 then return end
  dungeon.lastHello = now()
  send("HELLO|" .. compat.addonVersion())
end

-- Updates who is in the run and how long they've been present.
local function updatePlayers(run)
  local stamp = now()
  local elapsed = run.lastTick and math.max(0, math.min(stamp - run.lastTick, TICK_SECONDS * 4)) or 0
  local observedElapsed = run.lastTick and math.max(0, stamp - run.lastTick) or 0
  local observationGap = observedElapsed > TICK_SECONDS * 2
  run.lastTick = stamp
  local inside = run.inside and run.state == "ACTIVE"
  local observations, mine = {}, me()
  for _, member in ipairs(compat.groupMembers()) do
    local player = run.players[member.name]
    if not player then
      player = { firstSeen = stamp, presentSec = 0 }
      run.players[member.name] = player
    end
    if member.level then
      player.level = math.max(player.level or member.level, member.level)
      player.minLevel = math.min(player.minLevel or member.level, member.level)
    end
    player.lastSeen = stamp
    player.class = member.class or player.class
    player.role = ns.util.dungeonRole(member.role) or ns.util.dungeonRole(player.role)
    if run.integrity then
      local seen = player.integrity or { knownSec = 0, unknownSec = 0, mixedRole = false, knownIntervals = {} }
      player.integrity = seen
      if run.state == "ACTIVE" then
        local role = ns.util.dungeonRole(member.role)
        if role and seen.lockedRole and role ~= seen.lockedRole then seen.mixedRole = true end
        if role and not seen.lockedRole then seen.lockedRole = role end
      end
      observations[member.name] = inside and compat.dungeonPresence(member.unit) == true
    end
    player.guid = member.guid or player.guid
    -- (stage B) The character id from that GUID; once known it is kept (a different id for the same name is never written over it).
    if not player.id then player.id = ns.util.charId(member.guid) end
    player.inGuild = member.inGuild or player.inGuild
    -- (9.3) The guild the game reports for this player; kept when it is unknown for a moment (out of range).
    if member.guild then player.guild = member.guild end
    -- (9.3.6) The player's faction as the client reported it (kept when unknown for a moment).
    if member.faction then player.faction = member.faction end
    if member.name == mine then
      local identity = ns.getDb().character
      if identity and type(identity.spec) == "string" and identity.spec ~= "" then player.spec = identity.spec end
    end
    if dungeon.addonUsers[member.name] or member.name == mine then
      player.addon = true
      player.deaths = player.deaths or 0
    end
    if inside and member.online then player.presentSec = player.presentSec + elapsed end
  end
  if run.integrity then
    for name, player in pairs(run.players) do
      local seen = player.integrity
      if seen and run.state == "ACTIVE" then
        if not observationGap and observations[name] and player.knownInside then
          seen.knownIntervals = seen.knownIntervals or {}
          local intervals, began = seen.knownIntervals, stamp - observedElapsed
          local last = intervals[#intervals]
          if last and last[2] == began then
            last[2] = stamp; seen.knownSec = seen.knownSec + observedElapsed
          elseif observedElapsed > 0 and #intervals < 64 then
            intervals[#intervals + 1] = { began, stamp }; seen.knownSec = seen.knownSec + observedElapsed
          else seen.unknownSec = seen.unknownSec + observedElapsed end
        else seen.unknownSec = seen.unknownSec + observedElapsed end
      end
      player.knownInside = observations[name] == true
    end
  end
end

-- ---------------------------------------------------------------------
-- The game's damage meter (9.6.11): each player's damage, healing, damage taken, interrupts and dispels in this run
-- ---------------------------------------------------------------------
-- Read out of combat only (compat.readMeter). The meter's overall session may hold what came before the run, so the
-- first reading before the first pull is the run's zero point; if the meter starts over during the run (its time goes
-- down), what was counted so far is kept and the new totals are added on top. A run whose zero point was never taken
-- (a pull right at the entrance, or a value the game still hid then) counts from the first reading it gets (10.4.0; it used to
-- record nothing at all): what came before is left out, so the numbers per second stay right and nothing from before the run is in.
-- run.meterWhy says why a run has no numbers (compat.readMeter's reason), for the saved file only.
-- Saved as player.meter = { d = damage, h = healing, t = damage taken, i = interrupts, x = dispels } and run.meterSec.
-- (10.0.3) Plus a = avoidable damage taken, only when the game listed it at the zero point and at this reading (a reading that
-- cannot see it keeps the last value); a player without `a` means "not known", a = 0 means "none taken".
local function meterKey(run, source)
  if source.guid then
    for name, player in pairs(run.players) do if player.guid == source.guid then return name end end
  end
  if source.name and run.players[source.name] then return source.name end
  return nil
end

local function readMeter(run)
  if not run or not compat.readMeter then return end
  local reading, why = compat.readMeter()
  if not reading then
    if not run.meterSec then run.meterWhy = why end
    return
  end
  run.meterWhy = nil
  local state = run.meterState
  if run.state == "DETECTED" or run.state == "STARTING" or not state then
    if run.state ~= "DETECTED" and run.state ~= "STARTING" and (run.state ~= "ACTIVE" or run.meterSec) then return end
    -- Before the first pull (or the first readable moment after it): this reading is the zero point.
    local base = {}
    local hasA = reading.has and reading.has.a or false
    for id, source in pairs(reading.sources) do
      local row = {}
      for _, key in ipairs(compat.meterStatKeys) do row[key] = source[key] or 0 end
      if hasA then row.a = source.a or 0 end
      base[id] = row
    end
    run.meterState = { base = base, carry = {}, carrySec = 0, lastSec = reading.sec, baseSec = reading.sec, hasA = hasA }
    return
  end
  if reading.sec + 2 < (state.lastSec or 0) then
    -- The meter started over: keep what was counted, count the new totals from zero.
    for name, player in pairs(run.players) do
      if player.meter then
        local kept = {}
        for _, key in ipairs(compat.meterStatKeys) do kept[key] = player.meter[key] or 0 end
        kept.a = player.meter.a
        state.carry[name] = kept
      end
    end
    state.carrySec = (run.meterSec or 0)
    state.base, state.baseSec = {}, 0
  end
  state.lastSec = reading.sec
  local readA = state.hasA and reading.has and reading.has.a or false
  for id, source in pairs(reading.sources) do
    local name = meterKey(run, source)
    if name then
      local base, carry = state.base[id] or {}, state.carry[name] or {}
      local meter = {}
      for _, key in ipairs(compat.meterStatKeys) do
        meter[key] = math.max(0, math.floor((carry[key] or 0) + (source[key] or 0) - (base[key] or 0) + 0.5))
      end
      if readA then
        meter.a = math.max(0, math.floor((carry.a or 0) + (source.a or 0) - (base.a or 0) + 0.5))
      else
        local last = run.players[name].meter
        meter.a = type(last) == "table" and last.a or nil
      end
      run.players[name].meter = meter
    end
  end
  run.meterSec = math.max(0, math.floor(state.carrySec + reading.sec - (state.baseSec or 0) + 0.5))
end
dungeon.readMeter = readMeter

-- ---------------------------------------------------------------------
-- Run lifecycle
-- ---------------------------------------------------------------------

local function makeId(recorder, stamp)
  return string.format("QG-%s-%s", date("!%Y%m%d-%H%M%S", stamp), recorder)
end

local function newRun(instance)
  local stamp = now()
  local recorder = electRecorder()
  local run = {
    id = makeId(recorder, stamp),
    protocolVersion = PROTOCOL_VERSION,
    addonVersion = compat.addonVersion(),
    gameBuild = GetBuildInfo and tostring(select(2, GetBuildInfo())) or nil,
    interface = compat.interfaceVersion(),
    gameEdition = ns.util.gameEdition(),
    state = "DETECTED",
    recorder = recorder,
    instanceId = instance.id,
    name = instance.name,
    difficultyId = instance.difficultyId,
    difficultyName = instance.difficultyName,
    challengeMode = compat.challengeActive(),
    activeChallenge = compat.challengeInfo(),
    detectedAt = stamp,
    encounters = {},
    players = {},
    reporters = { [me()] = true },
    -- Map identity and zero boss kills do not prove a fresh instance copy.
    integrity = { version = 2, startWitness = "unknown", startTrigger = "unknown", continuous = true, observer = me(), detectedAt = stamp },
    inside = true
  }
  local bosses = compat.dungeonBosses(instance.id)
  if bosses and #bosses > 0 then
    run.bossCount = #bosses
    run.finalEncounterId = bosses[#bosses].id
  end
  updatePlayers(run)
  run.state = "STARTING"
  pcall(readMeter, run)
  return run
end

-- (9.5.3) Death positions (9.1) and traced dungeon maps (9.2) are no longer recorded: no card or page drew them, and they
-- made the saved file heavier. Saved runs lose them at the next sync check (dungeon.markSynced), and a DPOS line from an
-- older guildmate is ignored.

local function save(run)
  local d = db()
  if d then d.current = run end
end

local serialize

-- (9.3) Never silent: a run that ended ABANDONED after bosses died will not count, and the member is told
-- once why and what to do. A compact diagnostic (dungeon, instance id, last kills, how the final boss is
-- known) is saved on the run and goes to the bot with it, so a final boss the addon does not know can be
-- found from production instead of guessed. Only ids and boss names; nothing about people.
local function diagText(value, max) return string.sub((string.gsub(tostring(value or ""), "[|;:,=\r\n]", " ")), 1, max) end
local function explainAbandoned(run)
  if run.state ~= "ABANDONED" or run.explained then return end
  local kills = {}
  for _, encounter in ipairs(run.encounters or {}) do
    if encounter.success and not encounter.kind and tonumber(encounter.id) then kills[#kills + 1] = encounter end
  end
  if #kills == 0 then return end
  run.explained = true
  local how = "unknown"
  if run.finalEncounterId then how = "journal"
  elseif compat.dungeonFinalKnown and compat.dungeonFinalKnown(tonumber(run.instanceId)) then how = "table" end
  local last = {}
  for index = math.max(1, #kills - 2), #kills do last[#last + 1] = tostring(tonumber(kills[index].id)) .. "/" .. diagText(kills[index].name, 30) end
  run.diagnostic = string.sub(string.format("i=%s;d=%s;ed=%s;k=%d;f=%s;last=%s;why=%s", tostring(tonumber(run.instanceId) or 0),
    tostring(tonumber(run.difficultyId) or 0), diagText(run.gameEdition, 20), #kills, how, table.concat(last, "+"), diagText(run.endReason, 30)), 1, 240)
  if run.endReason == "manual" then return end
  -- One line per session at most: a login that finishes several old runs must not flood the chat.
  if dungeon.explainedThisSession then return end
  dungeon.explainedThisSession = true
  local command = ns.standalone and "/gdungeons check" or "/guilded dungeon check"
  ns.message(string.format(T("This dungeon run (%s) ended before its final boss was killed (%d boss(es) down), so it will not count. If you did kill the final boss, type %s and tell an officer what it says."),
    tostring(run.name or "?"), #kills, command))
end

dungeon.explain = explainAbandoned

-- Stores a finished run for export, tells the group, and shares it with
-- officers who are online.
local function finalize(run)
  local d = db()
  if not d then return end
  updatePlayers(run)
  if run.meterState then
    if compat.inCombat() then d.meterPending = run.id else pcall(readMeter, run); run.meterState = nil end
  end
  if run.startedAt and run.endedAt then run.durationSec = run.endedAt - run.startedAt end
  if run.state == "COMPLETED" and (not run.durationSec or run.durationSec <= 0) then
    run.state = "INVALID"
    run.endReason = "zero duration"
  end
  run.inside = nil
  run.lastTick = nil
  d.runs[run.id] = run
  d.current = nil
  -- Stay finished across zone notifications and /reload inside the same clear.
  if run.state == "COMPLETED" then d.completedInstanceId, d.completedAt = run.instanceId, run.endedAt end
  pcall(dungeon.sendRun, run)
  -- Dungeon scores (Scores.lua) learn from every finished run.
  if ns.onDungeonRunFinished then pcall(ns.onDungeonRunFinished, run) end
  -- Automatic results wait for a safe exit. The summary hook remains the manual reopen action.
  if ns.onDungeonResultReady then pcall(ns.onDungeonResultReady, run) end
  ns.message(string.format(T("Dungeon run %s: %s%s."), run.state, run.name or "?",
    run.durationSec and run.state == "COMPLETED" and string.format(T(" in %d:%02d"), math.floor(run.durationSec / 60), run.durationSec % 60) or ""))
  pcall(explainAbandoned, run)
  if ns.onDungeonChange then pcall(ns.onDungeonChange) end
end

local function killedABoss(run)
  for _, encounter in ipairs(run.encounters or {}) do if encounter.success and not encounter.kind then return true end end
  return false
end

local function finish(state, reason)
  local d = db()
  local run = d and d.current
  if not run or TERMINAL[run.state] then return end
  if state == "COMPLETED" and run.state ~= "ACTIVE" then
    ns.message(T("The run hasn't started yet (no pull). Use /guilded dungeon start first, or abandon it."))
    return
  end
  run.state = state
  run.endedAt = now()
  if state == "COMPLETED" then run.completedBy = reason else run.endReason = reason end
  -- Trash pulled on the way out after a finished wing is not a run of the next one: forget it, nothing to tell or keep.
  if state == "ABANDONED" and run.nextWing and not killedABoss(run) then
    d.current = nil
    if ns.onDungeonChange then pcall(ns.onDungeonChange) end
    return
  end
  -- Kills were recorded but none was recognised as the final boss: leave a trace (game ids and
  -- boss names only) so an unknown Forever dungeon id or name can be added to Compat.lua.
  -- (9.1.7) Kills were recorded but none was recognised as the final boss: leave a trace. Skipped only when the
  -- final boss is KNOWN (journal id or Compat) and the last successful kill is clearly not it (Wailing Caverns,
  -- 12 November: last kill Verdan, final boss Mutanus, group disbanded): that run is just unfinished. A last kill
  -- that IS the final boss but went unmatched (name variant, id mismatch) is exactly what the trace is for.
  if state == "ABANDONED" and ns.logDiagnostic and not run.challengeMode then
    local last
    for _, encounter in ipairs(run.encounters or {}) do if encounter.success and not encounter.kind then last = encounter end end
    if last then
      local finalKnown = run.finalEncounterId ~= nil or (ns.compat and ns.compat.dungeonFinalKnown and ns.compat.dungeonFinalKnown(tonumber(run.instanceId)))
      local lastIsFinal = (run.finalEncounterId ~= nil and tonumber(last.id) == run.finalEncounterId)
        or (ns.compat and ns.compat.isForeverFinalBossName and ns.compat.isForeverFinalBossName(run.instanceId, last.name))
        or (ns.compat and ns.compat.isDungeonFinalBoss and ns.compat.isDungeonFinalBoss(run.instanceId, last.id, last.name, run.difficultyId))
      if not (finalKnown and not lastIsFinal) then
        pcall(ns.logDiagnostic, "DUNGEON_FINAL_UNMATCHED", string.format("instance %s (%s) last kill %s %s; abandoned: %s",
          tostring(run.instanceId), tostring(run.gameEdition), tostring(last.id), tostring(last.name), tostring(reason)))
      end
    end
  end
  send(string.format("END|%s|%s|%d|%s", run.id, state, run.endedAt, reason or ""))
  finalize(run)
end

local function activate(stamp, trigger)
  local d = db()
  local run = d and d.current
  if not run or run.state ~= "STARTING" then return end
  run.state = "ACTIVE"
  run.startedAt = stamp or now()
  run.startTrigger = trigger or "first combat"
  if run.integrity then
    run.integrity.startTrigger = run.startTrigger
    if run.startTrigger == "first combat" then run.integrity.combatAt = now() end
  end
  run.lastTick = run.startedAt
  updatePlayers(run)
  send(string.format("ACTIVE|%s|%d", run.id, run.startedAt))
  save(run)
  ns.message(string.format(T("Dungeon run started: %s. Good luck!"), run.name or "?"))
  if ns.onDungeonChange then pcall(ns.onDungeonChange) end
end

-- True inside a map with several wings once one of them was finished: the group may walk on to the next.
local function nextWingOpen(d, instance)
  return d.completedInstanceId ~= nil and instance ~= nil and instance.id == d.completedInstanceId and WING_MAPS[instance.id] == true
    and ns.util.gameEdition() ~= "retail" and now() - (tonumber(d.completedAt) or 0) >= NEXT_WING_AFTER_SECONDS
end

-- Dead or a ghost (also when the game does not let the addon see it).
local function playerIsDead()
  if not UnitIsDeadOrGhost then return false end
  local ok, dead = pcall(UnitIsDeadOrGhost, "player")
  if not ok then return false end
  return (ns.isSecret and ns.isSecret(dead)) or (dead and true or false)
end

-- Called on zone changes, login, and every tick.
local function evaluate()
  local d = db()
  if not d then return end
  local instance = compat.instance()
  local run = d.current
  local inDungeon = instance and instance.type == "party" and instance.id
  if not inDungeon or instance.id ~= d.completedInstanceId then d.completedInstanceId = nil end

  if run and not TERMINAL[run.state] then
    if inDungeon and instance.id == run.instanceId then
      run.inside = true
      run.leftAt = nil
      -- (9.3) The Encounter Journal is skipped in combat and may not know the map right at the zone-in, so a run
      -- that started without its final boss id looks again on the next quiet ticks (the same rule as newRun).
      if not run.finalEncounterId and (run.bossLookups or 0) < 10 and not compat.inCombat() then
        run.bossLookups = (run.bossLookups or 0) + 1
        local bosses = compat.dungeonBosses(instance.id)
        if bosses and #bosses > 0 then
          run.bossCount = #bosses
          run.finalEncounterId = bosses[#bosses].id
        end
      end
    else
      run.inside = false
      run.leftAt = run.leftAt or now()
      if run.state == "STARTING" or run.state == "DETECTED" then
        -- Never pulled anything: not a run.
        d.current = nil
        return
      end
      -- Trash pulled on the way out of a finished wing opened this run. It ends at the door (finish() forgets it), or the next visit
      -- within the grace period below would continue its clock. A dead player running back is still in it, and with a boss down it
      -- is a real run of the next wing: that one keeps the grace period of any run.
      if run.nextWing and not killedABoss(run) and not playerIsDead() then
        finish("ABANDONED", "left the dungeon")
        return
      end
      if now() - run.leftAt >= ABANDON_AFTER_SECONDS then
        finish("ABANDONED", "left the dungeon")
        return
      end
    end
    updatePlayers(run)
    if run.inside then pcall(readMeter, run) end
    save(run)
    return
  end

  local nextWing = inDungeon and nextWingOpen(d, instance)
  if inDungeon and (instance.id ~= d.completedInstanceId or nextWing) then
    local fresh = newRun(instance)
    fresh.nextWing = nextWing or nil
    save(fresh)
    if fresh.recorder == me() then send(string.format("START|%s|%d", fresh.id, fresh.instanceId)) end
    if not nextWing then ns.message(string.format(T("Dungeon detected: %s. The timer starts on the first pull (or /guilded dungeon start)."), instance.name)) end
    if ns.onDungeonChange then pcall(ns.onDungeonChange) end
  end
end

-- ---------------------------------------------------------------------
-- Summary format for sharing with officers (and what the export carries)
-- ---------------------------------------------------------------------

local function clean(text)
  return (string.gsub(tostring(text or ""), "[|;:,=]", " "))
end

serialize = function(run)
  local players = {}
  for name, player in pairs(run.players) do
    table.insert(players, table.concat({
      clean(name), clean(player.class or ""), clean(player.role or ""),
      player.deaths ~= nil and tostring(player.deaths) or "?",
      tostring(math.floor(player.presentSec or 0)), player.inGuild and "1" or "0"
    }, ":"))
  end
  local encounters = {}
  for _, encounter in ipairs(run.encounters) do
    if encounter.success and encounter.id and encounter.kind ~= "npc" then table.insert(encounters, tostring(encounter.id)) end
  end
  local summary = table.concat({
    "v=" .. PROTOCOL_VERSION, "av=" .. clean(run.addonVersion), "st=" .. run.state,
    "gb=" .. clean(run.gameBuild or ""), "tr=" .. clean(run.startTrigger or ""),
    "api=" .. tostring(run.interface or ""), "ed=" .. clean(run.gameEdition or ""),
    "cm=" .. (run.challengeMode and "1" or "0"),
    "i=" .. tostring(run.instanceId or 0), "n=" .. clean(run.name), "d=" .. tostring(run.difficultyId or 0),
    "s=" .. tostring(run.startedAt or 0), "e=" .. tostring(run.endedAt or 0),
    "cb=" .. clean(run.completedBy or run.endReason or ""), "r=" .. clean(run.recorder),
    "enc=" .. table.concat(encounters, ","), "p=" .. table.concat(players, ",")
  }, ";")
  if run.challenge then
    local c = run.challenge
    summary = summary .. ";ch=" .. table.concat({ c.mapId, c.level, c.durationMs, c.timeLimitSec,
      c.onTime and "1" or "0", c.practiceRun and "1" or "0", c.eligibleForScore and "1" or "0",
      table.concat(c.affixIds or {}, ",") }, ":")
  end
  -- Optional fields keep older peers compatible and respect the 20-chunk limit.
  local specs, timeline = {}, {}
  for name, player in pairs(run.players) do
    if player.spec then specs[#specs + 1] = clean(name) .. ":" .. clean(player.spec) end
  end
  local levels = {}
  for name, player in pairs(run.players or {}) do
    if player.level and player.minLevel then levels[#levels + 1] = clean(name) .. ":" .. player.minLevel .. ":" .. player.level end
  end
  local levelData = ";lv=" .. table.concat(levels, ",")
  if #summary + #levelData <= CHUNK_BYTES * 20 then summary = summary .. levelData end
  local extra = ";sp=" .. table.concat(specs, ",")
  if #summary + #extra <= CHUNK_BYTES * 20 then summary = summary .. extra end
  -- (9.4.1) Each player's guild and faction are built first and their room is kept free: a long dungeon's timeline (up to 100
  -- kills and bosses) used to fill the 20 chunks, so a guildmate's copy of the run arrived without them and the run card showed no guild.
  local guilds, factions = {}, {}
  for name, player in pairs(run.players) do
    if player.guild and player.guild ~= "" then guilds[#guilds + 1] = clean(name) .. ":" .. clean(string.sub(player.guild, 1, 40)) end
    if player.faction == "ALLIANCE" or player.faction == "HORDE" then factions[#factions + 1] = clean(name) .. ":" .. string.sub(player.faction, 1, 1) end
  end
  -- (stage B) Character ids (low GUID part, hex) per player: a new key, so older peers skip it and nobody's `p=` entry changes.
  local ids = {}
  for name, player in pairs(run.players) do
    local id = ns.util.validId(player.id)
    if id then ids[#ids + 1] = clean(name) .. ":" .. id end
  end
  local idData = #ids > 0 and (";pi=" .. table.concat(ids, ",")) or ""
  local guildData = #guilds > 0 and (";gu=" .. table.concat(guilds, ",")) or ""
  local factionData = #factions > 0 and (";fa=" .. table.concat(factions, ",")) or ""
  local integrityData = ""
  if run.integrity then
    local observed, intervals, native = {}, {}, {}
    for name, player in pairs(run.players) do
      local p = player.integrity
      if p then observed[#observed + 1] = table.concat({ clean(name), p.knownSec, p.unknownSec, p.lockedRole or "", p.mixedRole and "1" or "0" }, ":") end
      if p and p.knownIntervals then
        local spans = {}
        for _, span in ipairs(p.knownIntervals) do spans[#spans + 1] = span[1] .. "." .. span[2] end
        intervals[#intervals + 1] = clean(name) .. ":" .. table.concat(spans, "/")
      end
    end
    local extra
    for _, e in ipairs(run.encounters or {}) do if e.source == "native" and e.at then native[#native + 1] = e.id .. ":" .. e.at end end
    extra = ";iv=2;iw=" .. clean(run.integrity.startWitness) .. ";ic=" .. (run.integrity.continuous and "1" or "0")
      .. ";io=" .. clean(run.integrity.observer) .. ";ie=" .. (run.integrity.detectedAt or "") .. ";ia=" .. (run.integrity.combatAt or "")
      .. ";it=" .. clean(run.integrity.startTrigger) .. ";ip=" .. table.concat(observed, ",")
      .. ";ix=" .. table.concat(intervals, ",") .. ";ns=" .. table.concat(native, ",") .. ";wa=" .. (run.integrity.witnessAt or "")
    integrityData = extra
  end
  -- (9.4.2) Everything the bot reads per player (levels, spec and the base fields are written above; guild, faction and the
  -- integrity data here) keeps its room; the timeline is the only part that is trimmed.
  local reserved = #guildData + #factionData + #integrityData + #idData
  for _, encounter in ipairs(run.encounters or {}) do
    if encounter.id and encounter.at then
      local row = table.concat({ encounter.id, clean(string.sub(encounter.name or "", 1, 100)), encounter.success and "1" or "0",
        encounter.at, encounter.startedAt or "" }, ":")
      if encounter.kind == "npc" then row = row .. ":npc" end
      local candidate = table.concat(timeline, ",") .. (#timeline > 0 and "," or "") .. row
      if #summary + #candidate + 4 + reserved > CHUNK_BYTES * 20 then break end
      timeline[#timeline + 1] = row
    end
  end
  if #timeline > 0 then summary = summary .. ";tl=" .. table.concat(timeline, ",") end
  if integrityData ~= "" and #summary + #integrityData <= CHUNK_BYTES * 20 then summary = summary .. integrityData end
  -- (9.3) Guild and faction after everything else; their room was reserved above, so they fit even with a long timeline.
  if guildData ~= "" and #summary + #guildData <= CHUNK_BYTES * 20 then summary = summary .. guildData end
  if factionData ~= "" and #summary + #factionData <= CHUNK_BYTES * 20 then summary = summary .. factionData end
  if idData ~= "" and #summary + #idData <= CHUNK_BYTES * 20 then summary = summary .. idData end
  return summary
end

local function deserialize(id, text)
  local fields = {}
  for key, value in string.gmatch(text, "([%a]+)=([^;]*)") do fields[key] = value end
  if tonumber(fields.v) ~= PROTOCOL_VERSION or not fields.st then return nil end
  local run = {
    id = id, protocolVersion = PROTOCOL_VERSION, addonVersion = fields.av, state = fields.st,
    gameBuild = fields.gb ~= "" and fields.gb or nil, startTrigger = fields.tr ~= "" and fields.tr or nil,
    interface = tonumber(fields.api), gameEdition = fields.ed ~= "" and fields.ed or nil,
    challengeMode = (fields.cm == "1" and fields.ed == "retail") or nil,
    instanceId = tonumber(fields.i), name = fields.n, difficultyId = tonumber(fields.d),
    startedAt = tonumber(fields.s) ~= 0 and tonumber(fields.s) or nil,
    endedAt = tonumber(fields.e) ~= 0 and tonumber(fields.e) or nil,
    recorder = fields.r, encounters = {}, players = {}, reporters = {}
  }
  if fields.ch and run.gameEdition == "retail" then
    local map, level, duration, limit, onTime, practice, eligible, affixes = string.match(fields.ch,
      "^(%d+):(%d+):(%d+):(%d+):([01]):([01]):([01]):([%d,]*)$")
    if map then
      run.challenge = { mapId = tonumber(map), level = tonumber(level), durationMs = tonumber(duration),
        timeLimitSec = tonumber(limit), onTime = onTime == "1", practiceRun = practice == "1",
        eligibleForScore = eligible == "1", affixIds = {} }
      for value in string.gmatch(affixes, "%d+") do
        if #run.challenge.affixIds >= 10 then run.challenge = nil; break end
        table.insert(run.challenge.affixIds, tonumber(value))
      end
    end
  end
  if fields.st == "COMPLETED" then run.completedBy = fields.cb else run.endReason = fields.cb end
  if run.startedAt and run.endedAt then run.durationSec = run.endedAt - run.startedAt end
  for encounterId in string.gmatch(fields.enc or "", "[^,]+") do
    table.insert(run.encounters, { id = tonumber(encounterId), success = true })
  end
  for entry in string.gmatch(fields.p or "", "[^,]+") do
    local name, class, role, deaths, present, inGuild = string.match(entry, "^([^:]*):([^:]*):([^:]*):([^:]*):([^:]*):([^:]*)$")
    name = name and ns.normalizeName(name)
    if name then
      run.players[name] = {
        class = class ~= "" and class or nil, role = ns.util.dungeonRole(role),
        deaths = tonumber(deaths), addon = deaths ~= "?", presentSec = tonumber(present) or 0, inGuild = inGuild == "1"
      }
    end
  end
  if fields.tl and fields.tl ~= "" then
    local timeline = {}
    for entry in string.gmatch(fields.tl, "[^,]+") do
      local kind = string.sub(entry, -4) == ":npc" and "npc" or nil
      if kind then entry = string.sub(entry, 1, -5) end
      local bossId, name, success, at, startedAt = string.match(entry, "^(%d+):([^:]*):([01]):(%d+):(%d*)$")
      if bossId and #timeline < 100 then
        timeline[#timeline + 1] = { id = tonumber(bossId), kind = kind, name = name ~= "" and name or nil,
          success = success == "1", at = tonumber(at), startedAt = tonumber(startedAt) }
      end
    end
    if #timeline > 0 then run.encounters = timeline end
  end
  for entry in string.gmatch(fields.lv or "", "[^,]+") do
    local name, low, high = string.match(entry, "^([^:]+):(%d+):(%d+)$")
    name, low, high = name and ns.normalizeName(name), tonumber(low), tonumber(high)
    if name and run.players[name] and low and high and low >= 1 and high <= 100 and low <= high then
      run.players[name].minLevel, run.players[name].level = low, high
    end
  end
  for entry in string.gmatch(fields.sp or "", "[^,]+") do
    local name, spec = string.match(entry, "^([^:]+):([^:]+)$")
    name = name and ns.normalizeName(name)
    if name and run.players[name] then run.players[name].spec = string.sub(spec, 1, 40) end
  end
  for entry in string.gmatch(fields.gu or "", "[^,]+") do
    local name, guild = string.match(entry, "^([^:]+):([^:]+)$")
    name = name and ns.normalizeName(name)
    if name and run.players[name] then run.players[name].guild = string.sub(guild, 1, 80) end
  end
  for entry in string.gmatch(fields.fa or "", "[^,]+") do
    local name, letter = string.match(entry, "^([^:]+):([AH])$")
    name = name and ns.normalizeName(name)
    if name and run.players[name] then run.players[name].faction = letter == "A" and "ALLIANCE" or "HORDE" end
  end
  for entry in string.gmatch(fields.pi or "", "[^,]+") do
    local name, id = string.match(entry, "^([^:]+):(%x+)$")
    name = name and ns.normalizeName(name)
    id = id and ns.util.validId(id)
    if name and id and run.players[name] then run.players[name].id = id end
  end
  if fields.iv == "2" and (fields.iw == "unknown" or fields.iw == "native-reset" and tonumber(fields.wa)) and (fields.ic == "1" or fields.ic == "0") then
    run.integrity = { version = 2, startWitness = fields.iw, witnessAt = tonumber(fields.wa), startTrigger = fields.it or "unknown", continuous = fields.ic == "1",
      observer = fields.io and ns.normalizeName(fields.io), detectedAt = tonumber(fields.ie), combatAt = tonumber(fields.ia) }
    for entry in string.gmatch(fields.ip or "", "[^,]+") do
      local name, known, unknown, role, mixed = string.match(entry, "^([^:]+):(%d+):(%d+):([^:]*):([01])$")
      name = name and ns.normalizeName(name)
      if name and run.players[name] then run.players[name].integrity = { knownSec = tonumber(known), unknownSec = tonumber(unknown), lockedRole = ns.util.dungeonRole(role), mixedRole = mixed == "1" } end
    end
    for entry in string.gmatch(fields.ix or "", "[^,]+") do
      local name, spans = string.match(entry, "^([^:]+):(.*)$")
      name = name and ns.normalizeName(name)
      local player = name and run.players[name]
      if player and player.integrity then
        player.integrity.knownIntervals = {}
        for a, b in string.gmatch(spans, "(%d+)%.(%d+)") do
          if #player.integrity.knownIntervals < 64 then table.insert(player.integrity.knownIntervals, { tonumber(a), tonumber(b) }) end
        end
      end
    end
    for id, at in string.gmatch(fields.ns or "", "(%d+):(%d+)") do
      for _, e in ipairs(run.encounters) do if e.id == tonumber(id) and e.at == tonumber(at) and not e.kind then e.source = "native" end end
    end
  end
  return run
end
dungeon.serialize = serialize
dungeon.deserialize = deserialize

-- Recovery for runs that ended ABANDONED although the final boss was recorded (see dungeon.recoverRuns below).
-- A run is completed only from a saved, timestamped, successful kill of a boss that today's tables call final,
-- taken inside the run's own time span: the client's own native kill, or (9.3) the same kill in a guildmate's copy
-- of this run (storePeerRun adds it with viaPeer). Nothing else is invented; the end time becomes the kill.
local RECOVERY_VERSION = 1
local function recoverOne(run)
  if not (run.state == "ABANDONED" and not run.challengeMode and run.startedAt and run.endedAt and run.gameEdition == ns.util.gameEdition()) then return false end
  local final
  for _, encounter in ipairs(run.encounters or {}) do
    if encounter.success and not encounter.kind and (encounter.source == "native" or encounter.viaPeer) and tonumber(encounter.id)
      and tonumber(encounter.at) and encounter.at > run.startedAt and encounter.at <= run.endedAt
      and ((run.finalEncounterId and tonumber(encounter.id) == run.finalEncounterId)
        or compat.isDungeonFinalBoss(run.instanceId, encounter.id, encounter.name, run.difficultyId)) then
      if not final or encounter.at > final.at then final = encounter end
    end
  end
  if not final then return false end
  local abandonedAt = run.endedAt
  run.state, run.endedAt, run.completedBy = "COMPLETED", final.at, "final boss"
  run.endReason, run.synced, run.diagnostic, run.explained = nil, nil, nil, nil
  run.recoveredFrom = { state = "ABANDONED", endedAt = abandonedAt, version = RECOVERY_VERSION, via = final.viaPeer }
  -- (9.3) A kill only a guildmate's copy vouched for: exported as such, never as this client's own native kill.
  run.peerConfirmed = final.viaPeer and true or nil
  run.durationSec = run.endedAt - run.startedAt
  -- Presence never exceeds the (shorter) run; observed intervals stop at the kill.
  for _, player in pairs(run.players or {}) do
    player.presentSec = math.min(player.presentSec or 0, run.durationSec)
    local seen = player.integrity
    if seen then
      local kept, known = {}, 0
      for _, span in ipairs(seen.knownIntervals or {}) do
        local from, to = span[1], math.min(span[2], run.endedAt)
        if from < to then kept[#kept + 1] = { from, to }; known = known + (to - from) end
      end
      seen.knownIntervals, seen.knownSec = kept, known
      seen.unknownSec = math.max(0, math.min(seen.unknownSec or 0, run.durationSec - known))
    end
  end
  if run.durationSec > 0 then
    if ns.onDungeonRunFinished then pcall(ns.onDungeonRunFinished, run) end
    return true
  end
  run.state, run.endedAt, run.completedBy, run.endReason, run.recoveredFrom, run.peerConfirmed = "ABANDONED", abandonedAt, nil, "left the dungeon", nil, nil
  run.durationSec = run.endedAt - run.startedAt
  return false
end

-- (9.5.6) A run this PC already confirmed and then dropped (the 300-run cap, the 30-day window) must never come back: a guildmate's
-- catch-up forwards it again, it would be stored as new and unsynced and wait for the companion every session. d.dropped[id] is a
-- tombstone (the run's end time), kept KEEP_PEER_DAYS and at most MAX_DROPPED ids; a run the bot already listed in
-- GuildedDungeonAccepted counts as dropped too.
local MAX_DROPPED = 3000
-- (9.5.12) The bot's list (hundreds of ids, read once at load from Standings.lua) as a set, so a check is one lookup instead of a
-- walk through the whole list for every run asked about. Built again when the list is another table or changed length.
local acceptedSet, acceptedFrom, acceptedCount = nil, nil, -1
local function acceptedIds()
  local list = GuildedDungeonAccepted
  if type(list) ~= "table" then return nil end
  if acceptedSet and acceptedFrom == list and acceptedCount == #list then return acceptedSet end
  acceptedSet, acceptedFrom, acceptedCount = {}, list, #list
  for _, accepted in ipairs(list) do acceptedSet[accepted] = true end
  return acceptedSet
end
function dungeon.isDropped(id)
  if not id then return false end
  local d = db()
  if d and type(d.dropped) == "table" and d.dropped[id] then return true end
  local set = acceptedIds()
  return set ~= nil and set[id] == true
end

local function tombstone(d, id, run)
  if type(d.dropped) ~= "table" then d.dropped = {} end
  d.dropped[id] = tonumber(run.endedAt) or tonumber(run.detectedAt) or now()
end

local function trimTombstones(d)
  if type(d.dropped) ~= "table" then return end
  local floor = now() - KEEP_PEER_DAYS * 86400
  local count, list = 0, {}
  for id, at in pairs(d.dropped) do
    if type(at) ~= "number" or at < floor then d.dropped[id] = nil
    else count = count + 1; list[#list + 1] = id end
  end
  if count > MAX_DROPPED then
    table.sort(list, function(x, y) if d.dropped[x] ~= d.dropped[y] then return d.dropped[x] < d.dropped[y] end return x < y end)
    for i = 1, count - MAX_DROPPED do d.dropped[list[i]] = nil end
  end
  if next(d.dropped) == nil then d.dropped = nil end
end

-- A run someone else reported: keep it, or merge into our copy (more
-- reporters = more trust; deaths take the highest count anyone saw).
local function storePeerRun(run, sender, delivery)
  local d = db()
  if not d or not run.id then return end
  local existing = d.runs[run.id]
  if not existing and dungeon.isDropped(run.id) then return end
  -- (9.3.1) A summary that came through the party or raid never changes a run this PC already holds (a stranger in the group
  -- cannot add reporters or players, recover or replace a guild run): only the guild's own copies merge.
  if existing and delivery ~= nil and delivery ~= "GUILD" then return end
  if not existing then
    -- (9.3.1) A run that only reached this PC through the group (a player outside the guild) is kept apart, in its own table
    -- (dungeon.carried): an older companion only reads dungeon.runs, so it can never upload a stranger's run as a guild one. A
    -- companion that knows the group relay reads the table and sends them to the public boards.
    local carried = d.carried
    if delivery ~= nil and delivery ~= "GUILD" then
      carried = carried or {}
      d.carried = carried
      local held = carried[run.id]
      if held then
        held.reporters = held.reporters or {}
        held.reporters[sender] = true
        return
      end
      -- Carried runs still waiting for the companion are limited in total and per sender (a stranger cannot fill the saved file,
      -- and the ones the companion already took do not count).
      local count, fromSender = 0, 0
      for _, other in pairs(carried) do
        if not other.groupSynced then
          count = count + 1
          if other.reporters and other.reporters[sender] then fromSender = fromSender + 1 end
        end
      end
      if count >= 100 or fromSender >= 10 then return end
      run.reporters = { [sender] = true }
      run.viaGroup = true
      carried[run.id] = run
      return
    end
    -- A copy through the guild: it is a guild run, and the carried copy (if any) is dropped (the guild lane takes it from here).
    if carried then carried[run.id] = nil end
    run.reporters = { [sender] = true }
    d.runs[run.id] = run
    if ns.onDungeonRunFinished then pcall(ns.onDungeonRunFinished, run) end
    return
  end
  existing.reporters = existing.reporters or {}
  existing.reporters[sender] = true
  -- (9.3) Our copy ended ABANDONED but a guildmate who was in the same run reports it COMPLETED by the final
  -- boss: take their saved kill (inside our own run window, and a boss our tables call final) and recover.
  if existing.state == "ABANDONED" and run.state == "COMPLETED" and run.completedBy == "final boss"
    and existing.instanceId == run.instanceId and existing.players and existing.players[sender] and existing.startedAt and existing.endedAt then
    for _, kill in ipairs(run.encounters or {}) do
      if kill.success and not kill.kind and tonumber(kill.id) and tonumber(kill.at) and kill.at > existing.startedAt and kill.at <= existing.endedAt
        and ((existing.finalEncounterId and tonumber(kill.id) == existing.finalEncounterId)
          or compat.isDungeonFinalBoss(existing.instanceId, kill.id, kill.name, existing.difficultyId)) then
        existing.encounters = existing.encounters or {}
        local known = false
        for _, old in ipairs(existing.encounters) do
          if tonumber(old.id) == tonumber(kill.id) and old.success and not old.kind and old.at == kill.at then known = true end
        end
        if not known and #existing.encounters < 100 then
          table.insert(existing.encounters, { id = tonumber(kill.id), name = diagText(kill.name, 60), success = true, at = kill.at, viaPeer = sender })
        end
      end
    end
    if recoverOne(existing) and not dungeon.peerRecoveryNoticed then
      dungeon.peerRecoveryNoticed = true
      ns.message(string.format(T("Guilded recovered a dungeon run (%s) from a guildmate's copy: its final boss was killed; it uploads with your next sync."), tostring(existing.name or "?")))
    end
  end
  -- An officer may first receive an old client's summary with IDs only.
  local function coverage(encounters)
    local count = 0
    for _, boss in ipairs(encounters or {}) do if boss.at then count = count + 1 end end
    return count
  end
  -- Promote a complete source report, never attach a peer's native checkpoints
  -- to our own observer identity. Old clients/prototypes have no origin.
  local oldOrigin = existing.integrity and existing.integrity.observer
  local newOrigin = run.integrity and run.integrity.observer
  local compatible = existing.instanceId == run.instanceId and existing.difficultyId == run.difficultyId
    and existing.startedAt == run.startedAt and existing.endedAt == run.endedAt
  local contains = true
  for _, old in ipairs(existing.encounters or {}) do
    local found = false
    for _, incoming in ipairs(run.encounters or {}) do
      if incoming.id == old.id and incoming.kind == old.kind and incoming.success == old.success
        and (not old.at or incoming.at == old.at) and (old.source ~= "native" or incoming.source == "native") then found = true end
    end
    if not found then contains = false end
  end
  local nativeUpgrade = false
  for _, incoming in ipairs(run.encounters or {}) do
    if incoming.source == "native" then
      local known = false
      for _, old in ipairs(existing.encounters or {}) do if old.id == incoming.id and old.kind == incoming.kind and old.source == "native" then known = true end end
      if not known then nativeUpgrade = true end
    end
  end
  if compatible and contains and newOrigin and (not oldOrigin or oldOrigin == newOrigin)
    and (not oldOrigin or coverage(run.encounters) > coverage(existing.encounters) or nativeUpgrade) then
    run.reporters = existing.reporters
    -- Preserve the superseded raw copy locally for diagnosis, without recursively
    -- exporting it as another witness or resetting any run/season identifier.
    run.previousObservation = existing.previousObservation or { integrity = existing.integrity, encounters = existing.encounters, players = existing.players }
    d.runs[run.id] = run
    if ns.onDungeonRunFinished then pcall(ns.onDungeonRunFinished, run) end
    return
  end
  if not existing.integrity and coverage(run.encounters) > coverage(existing.encounters) then existing.encounters = run.encounters end
  for name, player in pairs(run.players) do
    local mine = existing.players[name]
    if mine and player.level then mine.level = math.max(mine.level or player.level, player.level) end
    if mine and player.minLevel then mine.minLevel = math.min(mine.minLevel or player.minLevel, player.minLevel) end
    if mine and not mine.spec and player.spec then mine.spec = player.spec end
    -- Heal copies stored before the serializer fix: fill whatever this copy lacks, never overwrite a known value with nil.
    if mine then
      for _, field in ipairs({ "guild", "faction", "class", "role", "inGuild", "id" }) do
        if mine[field] == nil and player[field] ~= nil then mine[field] = player[field] end
      end
      if player.presentSec and (not mine.presentSec or player.presentSec > mine.presentSec) then mine.presentSec = player.presentSec end
    end
    if not mine then
      local copied = {}
      for field, value in pairs(player) do if field ~= "integrity" then copied[field] = value end end
      -- A relayed player's intervals were not observed by this report's author.
      if existing.integrity then copied.integrity = { knownSec = 0, unknownSec = existing.durationSec or 0, knownIntervals = {}, mixedRole = false } end
      existing.players[name] = copied
    elseif player.deaths and (not mine.deaths or player.deaths > mine.deaths) then mine.deaths = player.deaths; mine.addon = true end
  end
  if ns.onDungeonRunFinished then pcall(ns.onDungeonRunFinished, existing) end
end

-- ---------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------

local function run_recorder(run) return run and run.recorder end

-- Is `name` the leader of your party or raid?
local function leaderIs(name)
  if not UnitIsGroupLeader then return false end
  for _, member in ipairs(compat.groupMembers()) do
    if member.name == name then
      local ok, leader = pcall(UnitIsGroupLeader, member.unit)
      return ok and leader == true
    end
  end
  return false
end

local function onAddonMessage(text, sender, delivery)
  local d = db()
  local run = d and d.current
  local kind = string.match(text, "^(%u+)|")
  if kind == "HELLO" then
    if not dungeon.addonUsers[sender] then
      dungeon.addonUsers[sender] = true
      sayHello(true)
    end
    if run and run.players[sender] then run.players[sender].addon = true; run.players[sender].deaths = run.players[sender].deaths or 0 end
  elseif kind == "START" then
    local id, instanceId = string.match(text, "^START|([^|]+)|(%d+)$")
    dungeon.addonUsers[sender] = true
    -- Adopt the id of a recorder that sorts before ours, so the group ends
    -- up with a single run id.
    if run and not TERMINAL[run.state] and tonumber(instanceId) == run.instanceId and id ~= run.id and sender < (run.recorder or me()) then
      run.id = id
      run.recorder = sender
      save(run)
    end
  elseif kind == "ACTIVE" then
    local id, startedAt = string.match(text, "^ACTIVE|([^|]+)|(%d+)$")
    startedAt = tonumber(startedAt)
    -- A start time before this run was even detected (or in the future) is not believed.
    if run and run.players[sender] and run.id == id and startedAt and startedAt >= (run.detectedAt or 0) - 600 and startedAt <= now() + 60 then
      if run.state == "STARTING" then activate(startedAt, "peer")
      elseif run.state == "ACTIVE" and startedAt and startedAt < (run.startedAt or math.huge) then
        local gap = run.startedAt - startedAt
        run.startedAt = startedAt; run.startTrigger = "peer"
        if run.integrity then
          run.integrity.startTrigger = "peer"
          for _, p in pairs(run.players) do
            if p.integrity then p.integrity.unknownSec = p.integrity.unknownSec + gap end
          end
        end
        save(run)
      end
    end
  elseif kind == "DEATH" then
    local id, name, count = string.match(text, "^DEATH|([^|]+)|([^|]+)|(%d+)$")
    name = ns.normalizeName(name)
    local target = (run and run.id == id) and run or (d and d.runs[id or ""])
    if target and name == sender and target.players[name] then
      local player = target.players[name]
      player.addon = true
      player.deaths = math.max(player.deaths or 0, tonumber(count) or 0)
    end
  elseif kind == "DPOS" then
    -- (9.5.3) Death positions are no longer kept; older clients still send them.
  elseif kind == "END" then
    local id, state, endedAt, reason = string.match(text, "^END|([^|]+)|(%u+)|(%d+)|(.*)$")
    -- Only the run's recorder or the group leader can end the run for everyone, and only
    -- with an end time that makes sense (after the start, not in the future). Anyone else's
    -- END is ignored; their own client still records the run the normal way.
    local trusted = sender == run_recorder(run) or leaderIs(sender)
    local stamp = tonumber(endedAt)
    local sane = stamp and stamp <= now() + 60 and stamp >= ((run and (run.startedAt or run.detectedAt)) or 0)
    if run and run.id == id and trusted and sane and not TERMINAL[run.state] and (state == "COMPLETED" or state == "ABANDONED") then
      run.state = state
      run.endedAt = tonumber(endedAt)
      if state == "COMPLETED" then run.completedBy = reason else run.endReason = reason end
      if state == "COMPLETED" and not run.startedAt then run.startedAt = run.detectedAt end
      if state == "COMPLETED" and run.integrity and run.integrity.observer then d.peerCompletedRunId = run.id end
      finalize(run)
    end
  elseif kind == "REQUEST" and ns.isOfficerName and ns.isOfficerName(sender) then
    dungeon.replayPending(true)
  elseif kind == "DGS" and delivery == "GUILD" then
    dungeon.onDigest(text, sender)
  elseif kind == "SUMZ" and delivery == "WHISPER" then
    dungeon.onPackedSummary(text, sender)
  elseif kind == "ACK" then
    -- (9.0) A guildmate whose companion's bot already stored this run: stop replaying it at
    -- every login. Only our own copy is marked; the bot still dedupes by run id.
    local id = string.match(text, "^ACK|([^|]+)$")
    if id then dungeon.noteAck(id, sender, delivery) end
  elseif kind == "ACKS" then
    for _, id in ipairs(dungeon.listOf(text, "ACKS")) do dungeon.noteAck(id, sender, delivery) end
  elseif kind == "OFR" then
    dungeon.onOffer(text, sender, delivery)
  elseif kind == "WNT" then
    dungeon.onWant(text, sender, delivery)
  elseif kind == "SUM" then
    local id, index, total, payload = string.match(text, "^SUM|([^|]+)|(%d+)|(%d+)|(.*)$")
    index, total = tonumber(index), tonumber(total)
    if not id or not index or not total or total < 1 or total > 20 or index < 1 or index > total then return end
    if #id > 120 then return end
    -- (9.3) Guilded Dungeons keeps a guildmate's summary too (it only came from an authorized guild member, and the sender
    -- must be a player of the run it describes), so its companion can upload it as a heard run for a member with no
    -- companion. It does not forward copies (no catch-up module); unconfirmed copies are pruned after KEEP_PEER_DAYS.
    local count, senderCount = 0, 0
    for bufferKey, buffer in pairs(dungeon.incoming) do
      if not buffer.at or now() - buffer.at > 60 then dungeon.incoming[bufferKey] = nil
      else
        count = count + 1
        if buffer.sender == sender then senderCount = senderCount + 1 end
      end
    end
    local key = sender .. "|" .. id
    local pending = dungeon.incoming[key]
    if pending and pending.total ~= total then dungeon.incoming[key] = nil; return end
    if not pending and (count >= 64 or senderCount >= 4) then return end
    pending = pending or { parts = {}, count = 0, total = total, at = now(), sender = sender }
    -- (9.3) Every chunk renews the clock: a transfer slower than a minute overall is fine while chunks keep coming.
    pending.at = now()
    dungeon.incoming[key] = pending
    if not pending.parts[index] then pending.parts[index] = payload; pending.count = pending.count + 1 end
    if pending.count >= pending.total then
      dungeon.incoming[key] = nil
      dungeon.acceptSummary(id, table.concat(pending.parts), sender, delivery)
    end
  end
end

-- A complete summary of a guildmate's run (from SUM chunks or one unpacked SUMZ): kept only when the sender was in the run.
function dungeon.acceptSummary(id, summary, sender, delivery)
  local d = db()
  local peer = deserialize(id, summary)
  -- Only someone who was in the run can report it, and not with times in the future.
  if not (peer and peer.players[sender] and not ns.util.tooFarAhead(peer.endedAt or 0) and not ns.util.tooFarAhead(peer.startedAt or 0)) then return end
  local known = d and d.runs[id]
  -- (9.0) A replay of a run this PC's bot already stored: say so once, so the sender
  -- (a Guilded Dungeons-only player, or someone without the companion) stops replaying it.
  dungeon.markHeard(id, sender)
  if known and known.synced and not dungeon.ackedRecently(id) then
    dungeon.acked[id] = now()
    dungeon.stats.acksSent = dungeon.stats.acksSent + 1
    if delivery == "GUILD" then dungeon.guild("ack:" .. id, "ACK|" .. id) else dungeon.toGroup("ack:" .. id, "ACK|" .. id) end
  end
  storePeerRun(peer, sender, delivery)
end

-- (9.3.5) SUMZ|id|part|total|chunk: a run summary packed with the game's own compression, whispered to the guildmate who asked for it
-- (WNT) and said Z1. Chunks are put together like SUM chunks (same limits), then unpacked, size-checked and handled as a SUM.
local SUMZ_MAX_BYTES = 4000
local SUMZ_MAX_BASE64 = 6000
dungeon.incomingZ = {}
function dungeon.onPackedSummary(text, sender)
  local E, method = packer()
  if not E then return end
  local id, index, total, payload = string.match(text, "^SUMZ|([^|]+)|(%d+)|(%d+)|([%w+/=]+)$")
  index, total = tonumber(index), tonumber(total)
  if not id or not index or not total or total < 1 or total > 20 or index < 1 or index > total or #id > 120 then return end
  local count, senderCount = 0, 0
  for bufferKey, buffer in pairs(dungeon.incomingZ) do
    if not buffer.at or now() - buffer.at > 60 then dungeon.incomingZ[bufferKey] = nil
    else
      count = count + 1
      if buffer.sender == sender then senderCount = senderCount + 1 end
    end
  end
  local key = sender .. "|" .. id
  local pending = dungeon.incomingZ[key]
  if pending and pending.total ~= total then dungeon.incomingZ[key] = nil; return end
  if not pending and (count >= 16 or senderCount >= 2) then return end
  pending = pending or { parts = {}, count = 0, total = total, at = now(), sender = sender }
  pending.at = now()
  dungeon.incomingZ[key] = pending
  if not pending.parts[index] then pending.parts[index] = payload; pending.count = pending.count + 1 end
  if pending.count < pending.total then return end
  dungeon.incomingZ[key] = nil
  local joined = table.concat(pending.parts)
  -- 4000 bytes of summary pack to well under this; anything larger is refused before it is decoded or unpacked.
  if #joined > SUMZ_MAX_BASE64 then return end
  local ok, packed = pcall(E.DecodeBase64, joined)
  if not ok or type(packed) ~= "string" then return end
  local summary
  ok, summary = pcall(E.DecompressString, packed, method)
  if not ok or type(summary) ~= "string" or #summary > SUMZ_MAX_BYTES then return end
  dungeon.stats.packedHeard = (dungeon.stats.packedHeard or 0) + 1
  dungeon.acceptSummary(id, summary, sender, "GUILD")
end

local function recordEncounter(run, encounterId, name, success, kind)
  local stamp = now()
  local active = run.activeEncounter
  -- Clients can emit both END and BOSS_KILL for the same kill, in either order.
  for index = #run.encounters, 1, -1 do
    local previous = run.encounters[index]
    if success and previous.success and previous.at and math.abs(stamp - previous.at) <= 10
      and (previous.id == encounterId and previous.kind == kind
        or ns.dungeonRoutes and ns.dungeonRoutes.sameBoss(run.instanceId, run.difficultyId, previous, encounterId, kind)) then
      if previous.kind == "npc" and not kind then
        previous.id, previous.kind = encounterId, nil
        previous.source = "native"
        previous.name = name or previous.name
        save(run)
      end
      run.activeEncounter = nil
      return
    end
  end
  if #run.encounters < 100 then
    table.insert(run.encounters, { id = encounterId, kind = kind, source = kind == "npc" and "combat-log" or "native", name = name, success = success, at = stamp,
      startedAt = active and active.id == encounterId and active.startedAt or nil })
  end
  run.activeEncounter = nil
  save(run)
end

-- A peer END can arrive just before this client's native final-boss event.
-- Retain that real local event without reopening the run or announcing it twice.
local function lateNativeCompletion(encounterId, name)
  local d, instance = db(), compat.instance()
  local run = d and d.peerCompletedRunId and d.runs[d.peerCompletedRunId]
  if not run or not instance or instance.type ~= "party" or instance.id ~= run.instanceId
    or ns.isSecret(encounterId) or not tonumber(encounterId) or not run.endedAt or math.abs(now() - run.endedAt) > 5 then return end
  if not (run.finalEncounterId == tonumber(encounterId) or compat.isDungeonFinalBoss(run.instanceId, encounterId, name, run.difficultyId)) then return end
  local gap = math.max(0, now() - run.endedAt)
  run.endedAt = math.max(run.endedAt, now()); run.durationSec = run.endedAt - run.startedAt
  for _, p in pairs(run.players) do if p.integrity then p.integrity.unknownSec = p.integrity.unknownSec + gap end end
  recordEncounter(run, tonumber(encounterId), not ns.isSecret(name) and name or nil, true)
  d.current = nil; d.peerCompletedRunId = nil
  if ns.onDungeonRunFinished then pcall(ns.onDungeonRunFinished, run) end
end

local function onEvent(_, event, ...)
  -- (9.5.12) Every addon's messages reach this frame (boss mods and meters send one per pull or kill in a dungeon): another
  -- prefix leaves before any other work.
  if event == "CHAT_MSG_ADDON" then
    local prefix, text, channel, sender = ...
    if ns.isSecret and (ns.isSecret(prefix) or ns.isSecret(text) or ns.isSecret(channel) or ns.isSecret(sender)) then return end
    if prefix ~= PREFIX then return end
  end
  local d = db()
  if event == "PLAYER_LOGIN" then
    ns.util.noteCompanionLoad()
    if d and d.current and d.current.integrity and d.current.state == "ACTIVE" then
      -- Keep the original wall clock across reloads. The unobserved interval
      -- cannot earn presence, but a reload alone does not prove a reset.
      local gap = math.max(0, now() - (d.current.lastTick or now()))
      for _, p in pairs(d.current.players) do
        if p.integrity then p.integrity.unknownSec = p.integrity.unknownSec + gap end
      end
      d.current.lastTick = now()
      for _, p in pairs(d.current.players) do p.knownInside = false end
    end
    ns.comm.register(PREFIX)
    dungeon.loadedAt = now()
    if C_Timer then C_Timer.After(30, function()
      dungeon.markSynced()
      -- After markSynced: a recovered run is changed, so it must upload again.
      pcall(dungeon.recoverRuns)
      pcall(dungeon.remindWaiting)
      pcall(dungeon.noteOtherAddonVersion)
      dungeon.replayPending()
      if ns.isOfficer and ns.isOfficer() then dungeon.guild("request", "REQUEST|1") end
      -- (9.3) Offer the runs nobody confirmed, a random moment later so a whole guild logging in does not speak at once.
      dungeon.lastOnline = dungeon.onlineGuildmates()
      dungeon.scheduleOffer(10)
    end) end
    return
  end
  if not d then return end
  if event == "PLAYER_LOGOUT" then
    -- Logout and /reload both write the saved file the companion reads (overdueRuns).
    d.saveBeforeAt, d.lastSaveAt = d.lastSaveAt, now()
    return
  end
  if event == "PLAYER_ENTERING_WORLD" or event == "ZONE_CHANGED_NEW_AREA" then
    dungeon.markSyncedIfChanged()
    sayHello(false)
    evaluate()
  elseif event == "GROUP_ROSTER_UPDATE" then
    sayHello(false)
    pcall(dungeon.noteGroupChange)
    if not compat.inGroup() and d.current and d.current.state == "ACTIVE" and not d.current.inside then
      finish("ABANDONED", "group disbanded")
    elseif d.current then
      updatePlayers(d.current)
      save(d.current)
    end
  elseif event == "PLAYER_REGEN_DISABLED" then
    -- A group that pulls the next wing before the next tick still gets its run.
    if not d.current and nextWingOpen(d, compat.instance()) then evaluate() end
    local run = d.current
    if run and run.state == "ACTIVE" and run.inside and run.integrity and not run.integrity.combatAt then run.integrity.combatAt = now() end
    if run and run.state == "STARTING" and run.inside then activate() end
  elseif event == "PLAYER_REGEN_ENABLED" then
    -- (9.6.11) The game's meter can be read again: the run so far, or the last fight of a run that ended in combat.
    if d.current and not TERMINAL[d.current.state] and d.current.inside then pcall(readMeter, d.current); save(d.current) end
    local pending = d.meterPending and d.runs and d.runs[d.meterPending]
    d.meterPending = nil
    if pending and pending.meterState and (now() - (pending.endedAt or 0)) <= 300 then pcall(readMeter, pending) end
    if pending then pending.meterState = nil end
    flush()
    dungeon.flushAckNotices()
  elseif event == "CHALLENGE_MODE_START" then
    if ns.util.gameEdition() ~= "retail" then return end -- Mythic+ keystones are Retail only
    local instance = compat.instance()
    if not instance or instance.type ~= "party" then return end
    -- Inserting a new key starts a fresh attempt in the same instance.
    if d.current and d.current.state == "ACTIVE" then finish("ABANDONED", "challenge restarted") end
    d.current = nil
    d.completedInstanceId = nil
    evaluate()
    if d.current then
      d.current.challengeMode = true
      d.current.activeChallenge = compat.challengeInfo()
      activate(nil, "challenge start")
    end
  elseif event == "CHALLENGE_MODE_RESET" then
    if ns.util.gameEdition() ~= "retail" then return end
    if d.current and d.current.challengeMode then finish("ABANDONED", "challenge reset") end
  elseif event == "CHALLENGE_MODE_COMPLETED" then
    if ns.util.gameEdition() ~= "retail" then return end
    local run, instance = d.current, compat.instance()
    if run and run.challengeMode and run.state == "ACTIVE" and instance
      and instance.type == "party" and instance.id == run.instanceId then
      run.challenge = compat.challengeCompletion(run.activeChallenge)
      finish("COMPLETED", "challenge objectives")
    end
  elseif event == "ENCOUNTER_START" then
    local encounterId, name = ...
    local run, instance = d.current, compat.instance()
    if not run or TERMINAL[run.state] or not instance or instance.type ~= "party"
      or instance.id ~= run.instanceId or ns.isSecret(encounterId) or not tonumber(encounterId) then return end
    if run.state == "STARTING" then activate(nil, "encounter start") end
    if not run.activeEncounter or run.activeEncounter.id ~= tonumber(encounterId) then
      run.activeEncounter = { id = tonumber(encounterId), startedAt = now(), name = not ns.isSecret(name) and name or nil }
      save(run)
    end
  elseif event == "ENCOUNTER_END" then
    local encounterId, name, _, _, success = ...
    local run = d.current
    if not run and not ns.isSecret(success) and success == 1 then lateNativeCompletion(encounterId, name); return end
    local instance = compat.instance()
    if not run or TERMINAL[run.state] or not instance or instance.type ~= "party"
      or instance.id ~= run.instanceId or ns.isSecret(encounterId) or ns.isSecret(success) then return end
    if run.state == "STARTING" then activate(nil, "encounter end") end
    if not tonumber(encounterId) then return end
    recordEncounter(run, tonumber(encounterId), (not ns.isSecret(name)) and name or nil, success == 1)
    if success == 1 and not run.challengeMode and not compat.challengeActive() and ((run.finalEncounterId and tonumber(encounterId) == run.finalEncounterId)
      or compat.isDungeonFinalBoss(run.instanceId, encounterId, name, run.difficultyId)) then
      finish("COMPLETED", "final boss")
    end
  elseif event == "BOSS_KILL" then
    local run = d.current
    if not run then local encounterId, name = ...; lateNativeCompletion(encounterId, name); return end
    if not run or run.state ~= "ACTIVE" then return end
    local encounterId, name = ...
    if ns.isSecret(encounterId) or ns.isSecret(name) then return end
    local instance = compat.instance()
    if not instance or instance.type ~= "party" or instance.id ~= run.instanceId then return end
    if not tonumber(encounterId) then return end
    recordEncounter(run, tonumber(encounterId), name, true)
    if not run.challengeMode and not compat.challengeActive() and ((run.finalEncounterId and tonumber(encounterId) == run.finalEncounterId)
      or compat.isDungeonFinalBoss(run.instanceId, encounterId, name, run.difficultyId)) then
      finish("COMPLETED", "final boss")
    end
  elseif event == "PLAYER_DEAD" then
    local run = d.current
    if run and run.state == "ACTIVE" then
      local mine = run.players[me()] or { presentSec = 0 }
      run.players[me()] = mine
      mine.addon = true
      mine.deaths = (mine.deaths or 0) + 1
      save(run)
      send(string.format("DEATH|%s|%s|%d", run.id, me(), mine.deaths))
    end
  elseif event == "GUILD_ROSTER_UPDATE" then
    if ns.invalidateRoster then ns.invalidateRoster() end
    dungeon.noteOnline()
    -- Guild messages heard before the roster was loaded are handled now (see CHAT_MSG_ADDON below).
    local held = dungeon.early
    if held and (not ns.rosterReady or ns.rosterReady()) then
      dungeon.early = nil
      for _, item in ipairs(held) do
        if now() - item.at <= 120 then pcall(onEvent, nil, "CHAT_MSG_ADDON", item.prefix, item.text, item.channel, item.sender) end
      end
    end
  elseif event == "CHAT_MSG_ADDON" then
    local prefix, text, channel, sender = ...
    -- (9.3) Right after login the guild roster may not be loaded yet, so no guildmate can be recognised: keep a guild message
    -- for a short while instead of refusing it (the standalone addon reads the game's roster; Guilded has its own saved one).
    if ns.rosterReady and not ns.rosterReady() and prefix == PREFIX and channel == "GUILD" and type(text) == "string"
      and not ns.isSecret(text) and not ns.isSecret(sender) then
      dungeon.holdEarly(prefix, text, channel, sender)
      return
    end
    if not ns.comm.accept(prefix, text, channel, sender, PREFIX, function(author, delivery)
      local kind = string.match(text, "^(%u+)|")
      if kind == "DGS" then return delivery == "GUILD" and ns.comm.authorized(author, "guild") end
      if kind == "SUMZ" then return delivery == "WHISPER" and ns.comm.authorized(author, "guild") end
      if kind == "SUM" or kind == "ACK" or kind == "ACKS" or kind == "OFR" or kind == "WNT" then
        if delivery == "GUILD" then return ns.comm.authorized(author, "guild") end
        -- (9.3.1) The same run messages also travel in a party or raid, from players of any guild, to a player who carries them.
        return (delivery == "PARTY" or delivery == "RAID" or delivery == "INSTANCE_CHAT")
          and (kind ~= "SUM" or dungeon.canCarry()) and ns.comm.authorized(author, "group")
      end
      if kind == "REQUEST" then return delivery == "GUILD" and ns.comm.authorized(author, "guild") end
      return (delivery == "PARTY" or delivery == "RAID" or delivery == "INSTANCE_CHAT")
        and ns.comm.authorized(author, "group")
    end) then return end
    if ns.isSecret(prefix) or ns.isSecret(text) or ns.isSecret(sender) or prefix ~= PREFIX then return end
    sender = ns.normalizeName(sender)
    if not sender or sender == me() then return end
    onAddonMessage(text, sender, channel)
  end
end

-- ---------------------------------------------------------------------
-- Sync acknowledgement: the companion writes the run ids the bot received
-- into Standings.lua (GuildedDungeonAccepted); mark those synced and
-- forget them after 30 days. Since 9.0.8 the bot lists every run it received,
-- including a guildmate's copy of a run it already had and runs it refused,
-- and GuildedDungeonNotes says in a few words why a run earned nothing.
-- ---------------------------------------------------------------------

-- (9.5.12) Zone changes (every loading screen, and inside some dungeons) used to walk every saved run, the bot's whole list and the
-- tombstones each time. The companion's lists are only read at load, so a zone change repeats the pass only when they changed or
-- it is MARK_SYNCED_EVERY seconds old (the age-based pruning can wait that long). Login and direct calls always run it.
local MARK_SYNCED_EVERY = 600
local markedWith = {}
local function syncInputs(d)
  local accepted = type(GuildedDungeonAccepted) == "table" and GuildedDungeonAccepted or nil
  return d, accepted, accepted and #accepted or -1, type(GuildedDungeonNotes) == "table" and GuildedDungeonNotes or nil
end
function dungeon.markSyncedIfChanged()
  local d = db()
  if not d then return false end
  local db1, accepted, count, notes = syncInputs(d)
  local m = markedWith
  if m.at and now() - m.at < MARK_SYNCED_EVERY and now() >= m.at and m.d == db1 and m.accepted == accepted and m.count == count and m.notes == notes then
    return false
  end
  dungeon.markSynced()
  return true
end

-- A run one of this PC's characters played (the character logged in, or one Guilded saw log in here).
-- (9.5.12) This PC's character keys, worked out once per list instead of once per saved run.
local function hereNames()
  local names = {}
  local mine = me()
  if mine then names[#names + 1] = mine end
  local d = ns.getDb and ns.getDb()
  for _, info in pairs(d and type(d.myCharacters) == "table" and d.myCharacters or {}) do
    local name = type(info) == "table" and ns.normalizeName(info.name)
    if name then names[#names + 1] = name end
  end
  return names
end
local function playedHere(run, names)
  local players = type(run.players) == "table" and run.players or {}
  for _, name in ipairs(names or hereNames()) do
    if players[name] then return true end
  end
  return false
end

function dungeon.markSynced()
  local d = db()
  if not d then return end
  markedWith.d, markedWith.accepted, markedWith.count, markedWith.notes = syncInputs(d)
  markedWith.at = now()
  local accepted = type(GuildedDungeonAccepted) == "table" and GuildedDungeonAccepted or {}
  local notes = type(GuildedDungeonNotes) == "table" and GuildedDungeonNotes or nil
  -- (9.1.4) A 9.1.3 unsigned companion listed a guildmate's run it could not upload as received.
  -- No bot holds it: it is not synced, and nobody may be told it is (ACK, catch-up). Undo the
  -- marks saved then (the updated companion no longer lists those runs), and never set one again.
  for _, run in pairs(d.runs) do
    if run.syncNote == NOT_THIS_PC then run.synced, run.syncNote = nil, nil end
  end
  dungeon.hasCompanion() -- remembers that a companion has synced with this PC (the guildmate-run reminder needs it)
  for _, id in ipairs(accepted) do
    local carried = type(id) == "string" and string.sub(id, 1, 6) == "group:"
    if carried then
      -- (9.3.1) The companion took a run that only reached this PC through the group: it went to the public boards, not a guild.
      local viaGroupRun = d.carried and d.carried[string.sub(id, 7)]
      if viaGroupRun then viaGroupRun.groupSynced = true end
    end
    local run = (not carried) and d.runs[id] or nil
    local note = notes and notes[id]
    if run and note ~= NOT_THIS_PC then
      run.synced = true
      -- Only a companion that writes notes (9.0.8+) may clear one.
      if notes then
        run.syncNote = type(note) == "string" and note ~= "" and string.sub(string.gsub(note, "|", ""), 1, 80) or nil
      end
    end
  end
  local cutoff = now() - KEEP_SYNCED_DAYS * 86400
  local peerCutoff = now() - KEEP_PEER_DAYS * 86400
  local names = hereNames() -- ours: a run of any character of this PC, not only the one logged in
  for id, run in pairs(d.runs) do
    local at = run.endedAt or run.detectedAt or 0
    -- (9.0) A copy a guildmate's bot confirmed (ACK or catch-up) ages out like a synced one; a
    -- guildmate's run nobody confirmed goes after 45 days. Our own unconfirmed runs stay.
    local confirmed = run.synced or run.syncedVia
    local ours = playedHere(run, names)
    if (confirmed and at < cutoff) or (not confirmed and not ours and at < peerCutoff) then
      if confirmed then tombstone(d, id, run) end
      d.runs[id] = nil
      dungeon.stats.pruned = dungeon.stats.pruned + 1
    else
      run.deathPoints, run.trace, run.traceCount = nil, nil, nil
    end
  end
  if d.current then d.current.deathPoints, d.current.trace, d.current.traceCount = nil, nil, nil end
  do
    local list = {}
    for id, run in pairs(d.runs) do
      local confirmed = run.synced or run.syncedVia
      local ours = playedHere(run, names)
      list[#list + 1] = { id = id, at = run.endedAt or run.detectedAt or 0, class = confirmed and 0 or (ours and 2 or 1) }
    end
    if #list > MAX_RUNS then
      table.sort(list, function(x, y) if x.class ~= y.class then return x.class < y.class end if x.at ~= y.at then return x.at < y.at end return x.id < y.id end)
      for i = 1, #list - MAX_RUNS do
        if list[i].class == 0 then tombstone(d, list[i].id, d.runs[list[i].id]) end
        d.runs[list[i].id] = nil
        dungeon.stats.pruned = dungeon.stats.pruned + 1
      end
    end
  end
  trimTombstones(d)
  -- Carried runs of other players: taken ones go after the synced window, untaken ones when the companion would no longer read them.
  for id, run in pairs(d.carried or {}) do
    local at = type(run) == "table" and (run.endedAt or run.detectedAt) or 0
    if type(run) ~= "table" or (run.groupSynced and at < cutoff) or (not run.groupSynced and at < peerCutoff) then d.carried[id] = nil end
  end
  -- (9.3.1) The runs of a guild another character of this PC belongs to (parked in GuildedDB.otherGuilds) age out the same way: a
  -- synced one after the synced window, an unsent one when the companion would no longer read it. Said once, in neutral words.
  local root = GuildedDB
  local dropped = 0
  for _, parked in pairs(type(root) == "table" and type(root.otherGuilds) == "table" and root.otherGuilds or {}) do
    local parkedRuns = type(parked) == "table" and type(parked.dungeon) == "table" and parked.dungeon.runs or nil
    for id, run in pairs(type(parkedRuns) == "table" and parkedRuns or {}) do
      local at = type(run) == "table" and (run.endedAt or run.detectedAt) or 0
      if type(run) ~= "table" then parkedRuns[id] = nil
      elseif run.synced and at < cutoff then parkedRuns[id] = nil
      elseif not run.synced and at < peerCutoff then
        parkedRuns[id] = nil
        dropped = dropped + 1
      end
    end
  end
  if dropped > 0 then
    dungeon.parkedDropped = true
    dungeon.flushAckNotices()
  end
end

-- (9.0.8) Finished runs no bot has confirmed yet: neither ours (synced) nor a guildmate's (syncedVia).
-- (9.1.4) A companion without Discord sign-in (GuildedCompanion.mode = "device") uploads only runs
-- this PC's characters played, so a guildmate's run is not waiting on this PC: it stays unconfirmed
-- for a signed-in guildmate's companion, and is not counted here.
function dungeon.waitingRuns()
  local d = db()
  local list = {}
  local deviceOnly = type(GuildedCompanion) == "table" and GuildedCompanion.mode == "device"
  local names = deviceOnly and hereNames() or nil
  for id, run in pairs(d and d.runs or {}) do
    if not run.synced and not run.syncedVia and TERMINAL[run.state] and (not deviceOnly or playedHere(run, names)) then
      -- (9.5.6) The bot already listed it as received: it is confirmed, whatever this copy says.
      if dungeon.isDropped(id) then run.synced = true else list[#list + 1] = run end
    end
  end
  return list
end

-- (9.0.8) Runs the companion should already have delivered: saved to disk before the last save
-- (logout or /reload) with time for the companion to send them and bring the answer back before
-- this load. The companion answers within a minute, and Standings.lua is only read at load time.
local COMPANION_GRACE = 5 * 60
function dungeon.overdueRuns()
  local d = db()
  if not d then return {} end
  local last, before, loadedAt = tonumber(d.lastSaveAt), tonumber(d.saveBeforeAt), tonumber(dungeon.loadedAt) or now()
  local cutoff
  if last and loadedAt - last >= COMPANION_GRACE then cutoff = last
  elseif before and last and last - before >= COMPANION_GRACE then cutoff = before end
  local list = {}
  if not cutoff then return list end
  for _, run in ipairs(dungeon.waitingRuns()) do
    if (run.endedAt or 0) > 0 and run.endedAt < cutoff then list[#list + 1] = run end
  end
  return list
end

local function L(text) return ns.L and ns.L(text) or text end

-- (9.1) The three companion steps and the page link, one chat line each, for members who have no
-- companion running (also in the standalone Guilded Dungeons addon, which has no Home page).
local function sayCompanionSteps()
  local util = ns.util
  if not (util and util.companionSteps) then return end
  for _, line in ipairs(util.companionSteps()) do ns.message(line) end
  if util.COMPANION_STORE then ns.message(util.COMPANION_STORE) end
  ns.message(util.COMPANION_PAGE)
end

-- (9.1.3) Guilded and Guilded Dungeons are one product with one version. Side by side at different
-- versions (an older Guilded Dungeons left behind by an update) Guilded alone records the runs, so
-- nothing breaks, but say so once per session: the companion updates both, or the member can remove
-- Guilded Dungeons, which Guilded replaces.
function dungeon.noteOtherAddonVersion(force)
  if ns.standalone then return false end
  local other
  if C_AddOns and C_AddOns.GetAddOnMetadata then other = select(2, pcall(C_AddOns.GetAddOnMetadata, "GuildedDungeons", "Version")) end
  if type(other) ~= "string" and GetAddOnMetadata then other = select(2, pcall(GetAddOnMetadata, "GuildedDungeons", "Version")) end
  local mine = compat.addonVersion()
  if type(other) ~= "string" or other == "" or other == mine then return false end
  if dungeon.otherVersionSaid and not force then return false end
  if dungeon.otherVersionSaid == other and force then return false end
  dungeon.otherVersionSaid = other
  ns.message(string.format(L("Guilded Dungeons %s is installed next to Guilded %s. Guilded records your runs; update Guilded Dungeons with the Guilded Companion (or remove it)."), other, tostring(mine)))
  return true
end

-- (9.3.9) At most ONE short chat line per session, and only for runs that have waited more than a day. No companion guide is
-- printed by itself any more (it is /guilded companion, /gdungeons companion, the settings and info pages); the count also
-- shows in the minimap tooltip and in the dungeon status. Quiet login (ns.infoMessage) silences the line too.
local WAITING_LINE_AGE = 24 * 3600
function dungeon.remindWaiting()
  if dungeon.waitingReminded then return false end
  if compat.inCombat() then dungeon.remindAfterCombat = true return false end
  local count, cutoff = 0, now() - WAITING_LINE_AGE
  for _, run in ipairs(dungeon.waitingRuns()) do
    if (run.endedAt or 0) > 0 and run.endedAt < cutoff then count = count + 1 end
  end
  if count == 0 then return false end
  dungeon.waitingReminded = true
  local help = ns.standalone and "/gdungeons companion" or "/guilded companion"
  ns.infoMessage(string.format(L("%d dungeon run(s) waiting for the companion (%s for help)."), count, help))
  return true
end

-- (9.0) Every saved run, for the catch-up module (Modules/CatchUp.lua).
function dungeon.savedRuns()
  local d = db()
  return d and d.runs or {}
end

-- (9.0) A run a guildmate forwarded during catch-up: stored exactly as if `reporter` (who was
-- in the run, checked by the caller) had sent it, plus who passed it on. Returns true when new.
function dungeon.storeForwarded(run, reporter, via)
  local d = db()
  if not d or not run or not run.id or not run.players or not run.players[reporter] then return false end
  local isNew = d.runs[run.id] == nil and not dungeon.isDropped(run.id) -- (9.5.6) a dropped run is ignored, not new
  storePeerRun(run, reporter)
  if isNew and d.runs[run.id] then d.runs[run.id].forwardedBy = via end
  if isNew and ns.onDungeonChange then pcall(ns.onDungeonChange) end
  return isNew
end

-- Recovery for runs that ended ABANDONED although the client's own ENCOUNTER_END/BOSS_KILL
-- already recorded the final boss (8.4.4-8.4.6 did not know Forever's final-boss ids: a
-- Ragefire Chasm run with Bazzalan killed finished as ABANDONED). A run is completed only
-- from its own saved, timestamped, successful native kill of a boss that today's tables
-- call final, taken inside the run's own time span. Nothing else is invented: a run with
-- no such kill stays ABANDONED, and the end time becomes the kill, not the abandon time.
function dungeon.recoverRuns()
  local d = db()
  if not d then return 0 end
  local recovered = 0
  for _, run in pairs(d.runs) do
    if recoverOne(run) then recovered = recovered + 1 end
  end
  if recovered > 0 then
    -- (9.3.3) Only claims an upload when a companion is known here; otherwise says the runs are shared with the group and guild.
    local key = dungeon.hasCompanion() and "Guilded recovered %d dungeon run(s) whose final boss was killed; they upload with your next sync."
      or "Guilded recovered %d dungeon run(s) whose final boss was killed; they are offered to your group and guild."
    ns.message(string.format(L(key), recovered))
    if dungeon.noteGroupChange then pcall(dungeon.noteGroupChange) end
    if dungeon.scheduleOffer then pcall(dungeon.scheduleOffer) end
    if ns.onDungeonChange then pcall(ns.onDungeonChange) end
  end
  return recovered
end

-- Retry only our own recent unsynced runs. An officer arriving later can request
-- them; the server's run id makes a repeated upload idempotent.
-- (9.1.4) 30 days and 10 runs (were 7 and 5): the bot takes a guildmate's relayed run up to 30
-- days old (guildmate-relay.ts), and a run no guildmate heard in its first week was lost for good.
-- (9.3.5) `force` (an officer's REQUEST) skips the digest check below.
function dungeon.replayPending(force)
  if dungeon.lastReplay and now() - dungeon.lastReplay < 60 then return end
  dungeon.lastReplay = now()
  local runs = dungeon.ownUnconfirmed()
  local mine = (not force) and dungeon.digest() or nil
  for index = 1, math.min(REPLAY_RUNS, #runs) do
    -- A guildmate whose digest of this run's week equals ours already holds the run: nothing to send (the offer still goes out).
    if mine and dungeon.peerHolds(runs[index], mine) then
      dungeon.stats.digestSkipped = (dungeon.stats.digestSkipped or 0) + 1
    else
      dungeon.sendRun(runs[index])
    end
  end
end


-- ---------------------------------------------------------------------
-- (9.3) Runs-only catch-up on the GuildedDgn prefix (both addons). The summary of a finished run goes to the guild once, at
-- its end, and again at login; a guildmate who comes online later never heard it, and the standalone addon has no catch-up
-- module. Now a player with runs nobody confirmed OFFERS their ids (OFR, at most OFFER_IDS, once per OFFER_EVERY seconds, at
-- login and when more guildmates are online); a holder whose bot has a run answers ACKS, a holder with a companion that lacks
-- it answers WNT, and the author re-sends only what was asked for (at most RESEND_RUNS runs a round). Every answer waits a
-- random moment and is dropped when someone else answered first, so one holder answers in a big guild. Same acceptance as
-- every GuildedDgn guild message (GUILD channel, authorized sender; a SUM still needs the sender to be in the run).
-- ---------------------------------------------------------------------
local OFFER_EVERY = 600
local OFFER_IDS = 5
local RESEND_RUNS = 3
local RESEND_COOLDOWN = 300
local RESEND_GAP_MAX = 14400
local ANSWER_IDS = 24
local OFFER_FROM_SENDER_EVERY = 240
local ACK_EXPIRE = 600
local SOLICIT_WINDOW = 900
local SLOW_REOFFER = 21600
local LATER_EVERY = 30
dungeon.offerSeen, dungeon.resentAt, dungeon.resendGap = {}, {}, {}
dungeon.solicited, dungeon.heard, dungeon.later = {}, {}, {}
dungeon.answers = { acks = {}, wants = {}, count = 0, scheduled = false }
dungeon.groupAnswers = { acks = {}, wants = {}, count = 0, scheduled = false }

-- (9.3) Guild traffic never queues while the player is inside an instance: the queue is one line per prefix, so a guild
-- message held back there would also hold back this player's own START, DEATH and END for the live run. It waits here instead
-- (one slot per kind of job, so this cannot grow) and runs when the player is outside again.
local function outside() return not (ns.util and ns.util.inInstance and ns.util.inInstance()) end
function dungeon.runLater()
  dungeon.laterScheduled = false
  if next(dungeon.later) == nil then return end
  if not outside() then
    if C_Timer and C_Timer.After then dungeon.laterScheduled = true; C_Timer.After(LATER_EVERY + math.random(0, 10), dungeon.runLater) end
    return
  end
  local list = dungeon.later
  dungeon.later = {}
  for _, job in pairs(list) do pcall(job) end
end
function dungeon.defer(key, job)
  dungeon.later[key] = job
  if not dungeon.laterScheduled and C_Timer and C_Timer.After then
    dungeon.laterScheduled = true
    C_Timer.After(LATER_EVERY + math.random(0, 10), dungeon.runLater)
  end
end

-- ---------------------------------------------------------------------
-- (9.3.5) Compare before sending. A guildmate's addon that says "D1" (the digest capability) sends one short line with a hash of
-- the run ids it holds per week: DGS|1|D1|<week>:<hex6>,... (the last DIGEST_BUCKETS weeks; the hash is the sum of a 24-bit hash
-- of each run id, so the order does not matter and the value stays far below 2^31). When a peer's hash for a week equals ours, that
-- peer holds every run of ours in that week: the login replay does not send them again. When it differs we offer our own
-- unconfirmed runs of that week (OFR) and only the runs the peer then asks for (WNT) are sent. An addon without D1 never sends a
-- digest, so nobody skips anything for it and it keeps getting the replay exactly as before.
-- ---------------------------------------------------------------------
local DIGEST_WEEK, DIGEST_BUCKETS, DIGEST_MOD = 604800, 5, 16777216
local DIGEST_EVERY, DIGEST_PEER_TTL, DIGEST_PEERS_MAX, DIGEST_REPLY_GAP, DIGEST_MISMATCH_GAP = 600, 1800, 200, 120, 240
-- (9.3.5) Z1: this client can unpack a compressed run summary (SUMZ, whispered by an author to a guildmate who asked for the run). The
-- flag is only said where the game offers C_EncodingUtil (the same packing the ledger sync uses).
function dungeon.caps() return packer() and "D1,Z1" or "D1" end
dungeon.peerDigests, dungeon.digestOffered = {}, {}
dungeon.peerDigestCount = 0

local function idHash(id)
  local h = 7
  for i = 1, #id do h = (h * 31 + string.byte(id, i)) % DIGEST_MOD end
  return h
end
dungeon.idHash = idHash
local function bucketOf(run) return math.floor((run.endedAt or 0) / DIGEST_WEEK) end
dungeon.bucketOf = bucketOf

-- { [week] = hash } of the finished runs held here that ended within the last REPLAY_DAYS days.
function dungeon.digest()
  local d = db()
  local out = {}
  local cutoff = now() - REPLAY_DAYS * 86400
  for id, run in pairs(d and d.runs or {}) do
    if type(run) == "table" and TERMINAL[run.state] and (run.endedAt or 0) >= cutoff then
      local week = bucketOf(run)
      out[week] = ((out[week] or 0) + idHash(tostring(id))) % DIGEST_MOD
    end
  end
  return out
end

-- The newest DIGEST_BUCKETS weeks of a digest as "week:hex6,week:hex6".
function dungeon.digestText(digest)
  local weeks = {}
  for week in pairs(digest) do weeks[#weeks + 1] = week end
  table.sort(weeks, function(a, b) return a > b end)
  local parts = {}
  for i = 1, math.min(DIGEST_BUCKETS, #weeks) do parts[#parts + 1] = string.format("%d:%06x", weeks[i], digest[weeks[i]]) end
  return table.concat(parts, ",")
end

function dungeon.sendDigest(force)
  if not outside() then dungeon.defer("digest", function() dungeon.sendDigest(force) end) return false end
  if not force and dungeon.lastDigest and now() - dungeon.lastDigest < DIGEST_EVERY then return false end
  local text = dungeon.digestText(dungeon.digest())
  if text == "" then return false end
  dungeon.lastDigest = now()
  send("DGS|1|" .. dungeon.caps() .. "|" .. text, "GUILD")
  return true
end

-- Whether a guildmate heard recently holds every run we hold in this run's week.
function dungeon.peerHolds(run, mine)
  mine = mine or dungeon.digest()
  local week = bucketOf(run)
  local ours = mine[week]
  if ours == nil then return false end
  local current = now()
  for _, peer in pairs(dungeon.peerDigests) do
    if current - peer.at <= DIGEST_PEER_TTL and peer.caps.D1 and peer.buckets[week] == ours then return true end
  end
  return false
end

function dungeon.onDigest(text, sender)
  local capsText, list = string.match(text, "^DGS|1|([%w,]*)|([%d:%x,]*)$")
  if not capsText or not list or #text > 200 then return end
  local caps, buckets, count = {}, {}, 0
  for cap in string.gmatch(capsText, "[^,]+") do caps[cap] = true end
  if not caps.D1 then return end
  for week, hash in string.gmatch(list, "(%d+):(%x+)") do
    count = count + 1
    if count > DIGEST_BUCKETS then break end
    buckets[tonumber(week)] = tonumber(hash, 16)
  end
  if not dungeon.peerDigests[sender] then
    dungeon.peerDigestCount = dungeon.peerDigestCount + 1
    if dungeon.peerDigestCount > DIGEST_PEERS_MAX then dungeon.peerDigests, dungeon.peerDigestCount = {}, 1 end
  end
  dungeon.peerDigests[sender] = { at = now(), caps = caps, buckets = buckets }
  -- Answer with ours when this peer has not heard it lately (a digest goes both ways, once), after a random moment.
  -- One pending answer at most: the time is claimed now, so a burst of digests makes this client answer once, not once each.
  if (not dungeon.lastDigest or now() - dungeon.lastDigest >= DIGEST_REPLY_GAP) and not dungeon.digestReplyPending and C_Timer and C_Timer.After then
    dungeon.digestReplyPending = true
    dungeon.lastDigest = now()
    C_Timer.After(2 + math.random(0, 10), function()
      dungeon.digestReplyPending = false
      pcall(dungeon.sendDigest, true)
    end)
  end
  -- A week where the hashes differ: offer our own unconfirmed runs of it (the peer asks for the ones it lacks).
  local mine, differ = dungeon.digest(), nil
  for week, hash in pairs(buckets) do
    if mine[week] ~= nil and mine[week] ~= hash then differ = differ or {}; differ[week] = true end
  end
  if differ and (not dungeon.digestOffered[sender] or now() - dungeon.digestOffered[sender] >= DIGEST_MISMATCH_GAP) then
    dungeon.digestOffered[sender] = now()
    dungeon.offerRuns(true, differ)
  end
end

-- A companion has synced with this PC when its files exist with content (the empty Accepted.lua shipped with the addon is not one).
local function companionSeen()
  if type(GuildedCompanion) == "table" or type(GuildedLinkedMeta) == "table" then return true end
  if type(GuildedDungeonAccepted) == "table" and next(GuildedDungeonAccepted) ~= nil then return true end
  if type(GuildedDungeonNotes) == "table" and next(GuildedDungeonNotes) ~= nil then return true end
  return false
end
function dungeon.hasCompanion()
  local d = db()
  if companionSeen() then
    if d then d.companionEver = true end
    return true
  end
  return d and d.companionEver == true or false
end
-- A device-mode companion only uploads runs this PC's own characters played, so it never sends a guildmate's run: it must
-- neither ask for one nor count as a holder for it.
function dungeon.canUploadOthers()
  if type(GuildedCompanion) == "table" and GuildedCompanion.mode == "device" then return false end
  return dungeon.hasCompanion()
end

-- Who is known to hold a run (heard sending its summary or offering it): only such a sender's confirmation is trusted at once.
local function markHeard(id, sender)
  if not id or not sender then return end
  local list = dungeon.heard[id]
  if not list then
    dungeon.heardCount = (dungeon.heardCount or 0) + 1
    if dungeon.heardCount > 400 then dungeon.heard, dungeon.heardCount = {}, 1 end
    list = {}
    dungeon.heard[id] = list
  end
  list[sender] = true
end
dungeon.markHeard = markHeard
local function solicitedRecently(id)
  local at = dungeon.solicited[id]
  return at ~= nil and now() - at <= SOLICIT_WINDOW
end
local function ackedRecently(id)
  local at = dungeon.acked[id]
  return type(at) == "number" and now() - at < ACK_EXPIRE
end
dungeon.ackedRecently = ackedRecently

-- Own finished runs nobody confirmed yet, newest first (a run whose chunks were lost goes first). A run a guildmate's bot
-- confirmed once is only offered again slowly (a confirmation is not proof: anyone in the guild can send one); two different
-- guildmates, or this player's own companion, end it.
local function offerable(run)
  if run.synced or (run.ackCount or 0) >= 2 then return false end
  if run.syncedVia then
    local at = run.slowOfferedAt or run.syncedViaAt
    return at ~= nil and now() - at >= SLOW_REOFFER
  end
  return true
end
function dungeon.ownUnconfirmed()
  local d = db()
  local runs = {}
  local mine, cutoff = me(), now() - REPLAY_DAYS * 86400 -- (9.5.12) once per call, not once per saved run
  for _, run in pairs(d and d.runs or {}) do
    if offerable(run) and run.players and run.players[mine] and TERMINAL[run.state]
      and (run.endedAt or 0) >= cutoff then runs[#runs + 1] = run end
  end
  table.sort(runs, function(a, b)
    if (a.shareLostAt ~= nil) ~= (b.shareLostAt ~= nil) then return a.shareLostAt ~= nil end
    return (a.endedAt or 0) > (b.endedAt or 0)
  end)
  return runs
end

-- Sends the summary of one saved run in chunks; a chunk the game keeps refusing marks the run to be offered first next time.
function dungeon.sendRun(run, channel)
  channel = channel == "GROUP" and "GROUP" or "GUILD"
  -- Inside an instance the chunks wait (see above): held guild chunks at the head of the queue would hold up the live run's own messages.
  if not outside() then dungeon.defer("send:" .. channel .. ":" .. tostring(run.id), function() dungeon.sendRun(run, channel) end) return true end
  local summary = serialize(run)
  local total = math.ceil(#summary / CHUNK_BYTES)
  if total > 20 then return false end
  if channel == "GROUP" then
    -- (9.3.1) To the party you are in now (any guild), for whoever there carries it with a companion. Nothing when alone or in a raid.
    if not dungeon.smallGroup() then return false end
    dungeon.solicited[run.id] = now()
    run.groupSentAt = now()
    for part = 1, total do
      send(string.format("SUM|%s|%d|%d|%s", run.id, part, total, string.sub(summary, (part - 1) * CHUNK_BYTES + 1, part * CHUNK_BYTES)), "GROUP")
    end
    return true
  end
  run.shareLostAt = nil
  if run.syncedVia then run.slowOfferedAt = now() end
  dungeon.solicited[run.id] = now()
  local function lost() run.shareLostAt = now(); dungeon.resentAt[run.id] = nil; dungeon.lastReplay = nil end
  for part = 1, total do
    send(string.format("SUM|%s|%d|%d|%s", run.id, part, total, string.sub(summary, (part - 1) * CHUNK_BYTES + 1, part * CHUNK_BYTES)), "GUILD", lost)
  end
  -- A finished run of this player also goes to the group once, when it ends (a player with no companion and no guild is carried by it).
  if run.state == "COMPLETED" and not run.groupShared and run.players and run.players[me()] and dungeon.smallGroup() then
    if dungeon.sendRun(run, "GROUP") then run.groupShared = true end
  end
  return true
end
-- A re-send asked for by a guildmate or a group member (sendRun itself waits for the end of an instance).
-- (9.3.5) A run asked for (WNT) by a guildmate that said Z1 goes to that guildmate alone, compressed (SUMZ), when it is more than one
-- chunk long and the packed form needs fewer chunks. Everyone else gets the plain SUM on the guild channel as before.
function dungeon.sendRunPacked(run, asker)
  local peer = asker and dungeon.peerDigests[asker]
  local E, method = packer()
  if not (E and peer and peer.caps.Z1) then return false end
  local summary = serialize(run)
  local plain = math.ceil(#summary / CHUNK_BYTES)
  if plain <= 1 or plain > 20 then return false end
  local ok, packed = pcall(E.CompressString, summary, method)
  if not ok or type(packed) ~= "string" then return false end
  local encoded
  ok, encoded = pcall(E.EncodeBase64, packed)
  if not ok or type(encoded) ~= "string" then return false end
  local chunk = math.min(CHUNK_BYTES, 240 - (#run.id + 16))
  if chunk < 40 then return false end
  local total = math.ceil(#encoded / chunk)
  if total >= plain or total > 20 then return false end
  if not outside() then dungeon.defer("sendz:" .. asker .. ":" .. tostring(run.id), function() dungeon.sendRunPacked(run, asker) end) return true end
  run.shareLostAt = nil
  dungeon.solicited[run.id] = now()
  local address = ns.util.address and ns.util.address(asker) or asker
  for part = 1, total do
    send(string.format("SUMZ|%s|%d|%d|%s", run.id, part, total, string.sub(encoded, (part - 1) * chunk + 1, part * chunk)), "WHISPER", nil, address)
  end
  dungeon.stats.packedSent = (dungeon.stats.packedSent or 0) + 1
  return true
end
function dungeon.resend(run, channel, asker)
  if channel == "GUILD" and asker and dungeon.sendRunPacked(run, asker) then return true end
  return dungeon.sendRun(run, channel)
end

-- (9.3.1) Only a party of five or fewer shares runs with the group: in a raid, up to forty players would each send a summary.
function dungeon.smallGroup()
  if ns.util.groupChannel() ~= "PARTY" then return false end
  local size = GetNumGroupMembers and GetNumGroupMembers() or 1
  return type(size) == "number" and size <= 5
end

-- (9.3.1) Carrying for other players: this PC's companion uploads the runs of players near it. On by default; /guilded dungeon carry off.
function dungeon.carryOn()
  local d = db()
  return not d or d.carryGroupRuns ~= false
end
-- A player who carries needs a companion on this PC (it is the only thing that can leave the game).
-- (9.3.1) and a companion that says it knows the group relay (an older one would not read the carried table, and a bot that is not
-- told about it could not place the runs): GuildedCompanionFeatures is written by the companion with every update and goes stale
-- when it stops.
-- (9.3.3) The window lives in ns.util.companionFeatureFresh: a companion that rewrites the marker hourly counts as stopped after
-- about three hours; an older one keeps the seven-day window.
function dungeon.companionRelays() return ns.util.companionFeatureFresh("group-relay") end
function dungeon.canCarry() return dungeon.carryOn() and dungeon.companionRelays() end
-- A short group message (a confirmation): the same waiting rule as guild messages.
function dungeon.toGroup(key, text)
  if outside() then send(text, "GROUP") else dungeon.defer(key, function() dungeon.toGroup(key, text) end) end
end
-- A short guild message (a confirmation, an officer request): the same waiting rule.
dungeon.outside = outside
function dungeon.guild(key, text)
  if outside() then send(text, "GUILD") else dungeon.defer(key, function() dungeon.guild(key, text) end) end
end

function dungeon.offerRuns(force, weeks)
  local d = db()
  if not d then return false end
  if not outside() then dungeon.defer("offer", function() dungeon.offerRuns(force, weeks) end) return false end
  if not force and dungeon.lastOffer and now() - dungeon.lastOffer < OFFER_EVERY then return false end
  local ids, size = {}, 4
  for _, run in ipairs(dungeon.ownUnconfirmed()) do
    if #ids >= OFFER_IDS or size + #run.id + 1 > 240 then break end
    if not weeks or weeks[dungeon.bucketOf(run)] then
      ids[#ids + 1] = run.id
      size = size + #run.id + 1
      dungeon.solicited[run.id] = now()
      if run.syncedVia then run.slowOfferedAt = now() end
    end
  end
  if #ids == 0 then return false end
  dungeon.lastOffer = now()
  send("OFR|" .. table.concat(ids, ","), "GUILD")
  return true
end

-- At login (once the 30 s timer ran) and when more guildmates are online than at the last look, after a random moment.
local function scheduleOffer(delayBase)
  if dungeon.offerScheduled or not C_Timer or not C_Timer.After then return end
  dungeon.offerScheduled = true
  C_Timer.After((delayBase or 5) + math.random(0, 30), function()
    dungeon.offerScheduled = false
    pcall(dungeon.sendDigest)
    pcall(dungeon.offerRuns)
  end)
end
dungeon.scheduleOffer = scheduleOffer

-- (9.3.1) The same offer to the party or raid you are in: the ids of your runs nobody confirmed, so a player there whose companion
-- lacks one asks for it (WNT) and gets it (SUM) in the group. At most once per OFFER_EVERY seconds, a random moment after the
-- group changed.
local GROUP_REOFFER_GAPS = { 6 * 3600, 12 * 3600, 24 * 3600 }
local GROUP_REOFFER_DAYS = 7
local function groupOfferDue(run)
  local n = run.groupOffers or 0
  if n == 0 then return true end
  local current = now()
  if current - (run.groupOfferFirst or current) > GROUP_REOFFER_DAYS * 86400 then return false end
  local gap = GROUP_REOFFER_GAPS[n] or GROUP_REOFFER_GAPS[#GROUP_REOFFER_GAPS]
  return current - (run.groupOfferedAt or 0) >= gap
end
dungeon.groupOfferDue = groupOfferDue
local function noteGroupOffered(run)
  run.groupOffers = (run.groupOffers or 0) + 1
  run.groupOfferedAt = now()
  run.groupOfferFirst = run.groupOfferFirst or run.groupOfferedAt
  run.groupSentAt = run.groupSentAt or run.groupOfferedAt
end
function dungeon.offerToGroup()
  local d = db()
  if not d or not dungeon.smallGroup() then return false end
  if not outside() then dungeon.defer("offer-group", dungeon.offerToGroup) return false end
  if dungeon.lastGroupOffer and now() - dungeon.lastGroupOffer < OFFER_EVERY then return false end
  local ids, size = {}, 4
  for _, run in ipairs(dungeon.ownUnconfirmed()) do
    -- (9.3.3) A run is offered to groups on a widening schedule (6 h, 12 h, 24 h, then daily) for seven days after its first offer;
    -- a group member's confirmation proves nothing, so only the companion's own receipt (or the guild's) ends the offers earlier.
    if groupOfferDue(run) and #ids < OFFER_IDS and size + #run.id + 1 <= 240 then
      ids[#ids + 1] = run.id
      size = size + #run.id + 1
      dungeon.solicited[run.id] = now()
      noteGroupOffered(run)
    end
  end
  if #ids == 0 then return false end
  dungeon.lastGroupOffer = now()
  send("OFR|" .. table.concat(ids, ","), "GROUP")
  return true
end
function dungeon.noteGroupChange()
  if dungeon.groupOfferScheduled or not C_Timer or not C_Timer.After or not dungeon.smallGroup() then return end
  dungeon.groupOfferScheduled = true
  C_Timer.After(20 + math.random(0, 20), function()
    dungeon.groupOfferScheduled = false
    pcall(dungeon.offerToGroup)
  end)
end

local function onlineGuildmates()
  if not GetNumGuildMembers then return nil end
  local ok, _, online = pcall(GetNumGuildMembers)
  return ok and type(online) == "number" and online or nil
end
dungeon.onlineGuildmates = onlineGuildmates
-- Called on roster updates: a guildmate came online since the last look.
function dungeon.noteOnline()
  local online = onlineGuildmates()
  if not online then return end
  local more = dungeon.lastOnline and online > dungeon.lastOnline
  dungeon.lastOnline = online
  if more and dungeon.loadedAt and now() - dungeon.loadedAt >= 30 then scheduleOffer(5) end
end

local function listOf(text, tag)
  local list = string.match(text, "^" .. tag .. "|([^|]*)$")
  local ids = {}
  for id in string.gmatch(list or "", "[^,]+") do
    if #id <= 120 and #ids < 40 then ids[#ids + 1] = id end
  end
  return ids
end
dungeon.listOf = listOf

function dungeon.flushAnswers(channel)
  channel = channel == "GROUP" and "GROUP" or "GUILD"
  local q = channel == "GROUP" and dungeon.groupAnswers or dungeon.answers
  if not outside() then dungeon.defer("answers" .. channel, function() dungeon.flushAnswers(channel) end) return end
  q.scheduled = false
  local acks, wants = {}, {}
  for id in pairs(q.acks) do acks[#acks + 1] = id end
  for id in pairs(q.wants) do wants[#wants + 1] = id end
  table.sort(acks); table.sort(wants)
  q.acks, q.wants, q.count = {}, {}, 0
  local function emit(tag, ids)
    local line, used = {}, 0
    for _, id in ipairs(ids) do
      if used + #id + 1 > 200 and #line > 0 then send(tag .. "|" .. table.concat(line, ","), channel); line, used = {}, 0 end
      line[#line + 1] = id
      used = used + #id + 1
    end
    if #line > 0 then send(tag .. "|" .. table.concat(line, ","), channel) end
  end
  -- Remembered for a few minutes only: an answer the game dropped is given again when the offer comes back.
  for _, id in ipairs(acks) do dungeon.acked[id] = now() end
  dungeon.stats.acksSent = dungeon.stats.acksSent + #acks
  emit("ACKS", acks)
  emit("WNT", wants)
end

function dungeon.onOffer(text, sender, delivery)
  local d = db()
  if not d then return end
  local channel = delivery == "GUILD" and "GUILD" or "GROUP"
  local last = dungeon.offerSeen[sender]
  if last and now() - last < OFFER_FROM_SENDER_EVERY then return end
  dungeon.offerSeen[sender] = now()
  local q = channel == "GROUP" and dungeon.groupAnswers or dungeon.answers
  -- A guildmate's run is asked for by a guild companion; a group member's by any companion that carries (device mode included).
  local mayAsk = (channel == "GROUP" and dungeon.canCarry()) or (channel == "GUILD" and dungeon.canUploadOthers())
  for index, id in ipairs(listOf(text, "OFR")) do
    if index > OFFER_IDS or q.count >= ANSWER_IDS then break end
    local saved = d.runs[id]
    local held = channel == "GROUP" and d.carried and d.carried[id] or nil
    if saved then
      if saved.synced and not ackedRecently(id) and not q.acks[id] then q.acks[id] = true; q.count = q.count + 1 end
    elseif held then
      -- Already carried here: said once the companion took it, never asked for again.
      if held.groupSynced and not ackedRecently(id) and not q.acks[id] then q.acks[id] = true; q.count = q.count + 1 end
    elseif not q.wants[id] and mayAsk then
      q.wants[id] = true
      q.count = q.count + 1
    end
  end
  if q.count > 0 and not q.scheduled and C_Timer and C_Timer.After then
    q.scheduled = true
    C_Timer.After(2 + math.random(0, 10), function() pcall(dungeon.flushAnswers, channel) end)
  end
end

-- A guildmate asks for a run. Only answered for a run this PC offered a moment ago (or one the asker played), at most
-- RESEND_RUNS runs a round, and a run asked for again and again waits twice as long each time (a holder that keeps asking
-- for a run it then refuses cannot make this PC repeat it).
function dungeon.onWant(text, sender, delivery)
  local d = db()
  if not d then return end
  local channel = delivery == "GUILD" and "GUILD" or "GROUP"
  local sent, mine = 0, me()
  for _, id in ipairs(listOf(text, "WNT")) do
    dungeon.answers.wants[id] = nil -- someone asked already: no second ask from this PC
    dungeon.groupAnswers.wants[id] = nil
    local run = d.runs[id]
    if run and not run.synced and (run.ackCount or 0) < 2 and run.players and run.players[mine] and TERMINAL[run.state] and sent < RESEND_RUNS
      and (solicitedRecently(id) or run.players[sender])
      and (not dungeon.resentAt[id] or now() - dungeon.resentAt[id] >= (dungeon.resendGap[id] or RESEND_COOLDOWN)) then
      dungeon.resentAt[id] = now()
      dungeon.resendGap[id] = math.min((dungeon.resendGap[id] or RESEND_COOLDOWN / 2) * 2, RESEND_GAP_MAX)
      if dungeon.resend(run, channel, sender) then sent = sent + 1 end
    end
  end
end

-- A guildmate's bot says it has this run. Trusted at once only from someone in the run or someone heard sending its summary
-- (an offer or a recent exchange proves nothing: anyone can offer or answer); anything else is remembered and counts only when a second guildmate says the same. Even a trusted
-- confirmation only slows the offers down (see offerable): this PC's own companion, or two guildmates, end them.
local function plausibleAcker(saved, id, sender)
  if saved.players and saved.players[sender] then return true end
  if saved.reporters and saved.reporters[sender] then return true end
  return dungeon.heard[id] ~= nil and dungeon.heard[id][sender] == true
end
function dungeon.noteAck(id, sender, delivery)
  local d = db()
  local saved = id and d and d.runs[id]
  dungeon.answers.acks[id or ""] = nil
  dungeon.answers.wants[id or ""] = nil
  dungeon.groupAnswers.acks[id or ""] = nil
  dungeon.groupAnswers.wants[id or ""] = nil
  if not saved or saved.synced or not sender then return end
  -- (9.3.1) A confirmation heard in a group proves nothing (any player in it can send one): it only makes the next offer to the
  -- group slower. Only the guild's confirmations, or this PC's own companion, mark a run as taken.
  if delivery ~= nil and delivery ~= "GUILD" then
    saved.groupAckedAt = now()
    return
  end
  saved.ackers = saved.ackers or {}
  if saved.ackers[sender] == nil and (saved.ackCount or 0) < 5 then
    saved.ackers[sender] = now()
    saved.ackCount = (saved.ackCount or 0) + 1
  end
  if not (plausibleAcker(saved, id, sender) or (saved.ackCount or 0) >= 2) then return end
  if saved.syncedVia then return end
  saved.syncedVia = sender
  saved.syncedViaAt = now()
  dungeon.stats.acksHeard = dungeon.stats.acksHeard + 1
  if saved.players and saved.players[me()] and not saved.ackNoticed then
    saved.ackNoticed = true
    dungeon.ackNotices = dungeon.ackNotices or {}
    dungeon.ackNotices[#dungeon.ackNotices + 1] = { id = id, who = sender }
    dungeon.flushAckNotices()
  end
end

-- Chat lines wait for the end of combat: the notice of an upload, and the two once-a-session reminders.
function dungeon.flushAckNotices()
  if compat.inCombat() then return end
  local d = db()
  local list = dungeon.ackNotices
  dungeon.ackNotices = nil
  for _, item in ipairs(list or {}) do
    local run = d and d.runs[item.id]
    local who = ns.displayName and ns.displayName(item.who) or item.who
    ns.message(string.format(L("Your run %s was uploaded by %s's companion."), tostring(run and run.name or "?"), tostring(who or item.who)))
  end
  if dungeon.parkedDropped then
    dungeon.parkedDropped = nil
    ns.message(L("Some old dungeon runs of another guild could no longer be sent and were removed."))
  end
  if dungeon.remindAfterCombat then
    dungeon.remindAfterCombat = nil
    pcall(dungeon.remindWaiting)
  end
end

-- (9.3.9) The separate "guildmate runs are waiting" chat line is gone: dungeon.remindWaiting counts every waiting run in its one line.

-- Guild messages that arrived before the guild roster did (right after login) wait here and are handled once it is there.
function dungeon.holdEarly(prefix, text, channel, sender)
  dungeon.early = dungeon.early or {}
  if #dungeon.early >= 30 then return end
  dungeon.early[#dungeon.early + 1] = { prefix = prefix, text = text, channel = channel, sender = sender, at = now() }
end

-- ---------------------------------------------------------------------
-- Commands
-- ---------------------------------------------------------------------

local function canControl()
  return compat.isLeader() or ns.isOfficer() or not compat.inGroup()
end

-- (9.1.4, run trust) Runs the bot received from this PC's companion but does not count yet: it needs a second
-- player's addon (or a party member known to the guild roster). Written by the companion as GuildedDungeonPending
-- { [runId] = reason }. They are NOT synced: the author keeps replaying them and nobody ACKs them.
function dungeon.pendingRuns()
  local d = db()
  local list = {}
  local notes = type(GuildedDungeonPending) == "table" and GuildedDungeonPending or {}
  for id, reason in pairs(notes) do
    local run = d and d.runs[id]
    if run and not run.synced and not run.syncedVia and type(reason) == "string" then list[#list + 1] = { run = run, reason = reason } end
  end
  return list
end

local function status()
  local d = db()
  local run = d and d.current
  if not run then
    local total = 0
    for _ in pairs(d and d.runs or {}) do total = total + 1 end
    local pending = #dungeon.waitingRuns()
    ns.message(string.format(L("No dungeon run in progress. Saved runs: %d (%d waiting to reach Discord)."), total, pending))
    local mine = #dungeon.ownUnconfirmed()
    if mine > 0 then ns.message(string.format(L("Not uploaded yet: %d of your runs."), mine)) end
    local held = dungeon.pendingRuns()
    if #held > 0 then
      ns.message(string.format(L("%d received by Discord, not counted yet: %s."), #held, string.sub((string.gsub(held[1].reason, "|", "")), 1, 80)))
    end
    if pending > 0 then
      local overdue = #dungeon.overdueRuns() > 0
      ns.message(overdue
        and L("Is the Guilded Companion app running on this PC? Start it from the Windows Start menu: it sends your runs when you /reload or log out.")
        or L("They go to Discord when you /reload or log out while the Guilded Companion app is running."))
      if overdue then sayCompanionSteps() end
    end
    return
  end
  local elapsed = run.startedAt and (now() - run.startedAt) or 0
  local kills = 0
  for _, encounter in ipairs(type(run.encounters) == "table" and run.encounters or {}) do if encounter.success then kills = kills + 1 end end
  local recorder = run.recorder or "?"
  if ns.displayName then recorder = ns.displayName(recorder) or recorder end
  ns.message(string.format("%s - %s%s - bosses %d%s - recorder %s", run.name or "?", tostring(run.state),
    run.state == "ACTIVE" and string.format(" %d:%02d", math.floor(elapsed / 60), elapsed % 60) or "",
    kills, run.bossCount and ("/" .. run.bossCount) or "", tostring(recorder)))
end

local function check()
  local features = compat.features()
  local lines = {}
  for name, ok in pairs(features) do table.insert(lines, (ok and "OK " or "NO ") .. name) end
  table.sort(lines)
  ns.message(L("Dungeon tracking on this client:") .. " " .. table.concat(lines, ", "))
  local instance = compat.instance()
  if instance then
    local bosses = compat.dungeonBosses(instance.id)
    ns.message(string.format(L("Here: %s (id %s, %s, difficulty %s). Final boss from journal: %s"), instance.name, tostring(instance.id),
      instance.type, tostring(instance.difficultyId), bosses and bosses[#bosses].name or L("not available (use Complete)")))
  end
end

ns.commandHandlers = ns.commandHandlers or {}
local function handleDungeonCommand(args)
  local action = string.lower(args[1] or "status")
  local d = db()
  -- (9.1.3) Never silent: a member who types /guilded dungeon always gets a line back.
  if not d then ns.message(L("Dungeon data is not loaded yet. Try again in a moment, or /reload.")) return end
  if action == "status" then status()
  elseif action == "results" then
    local latest, mine = nil, me()
    for _, run in pairs(d.runs) do
      if run.players and run.players[mine] and (not latest or (run.endedAt or 0) > (latest.endedAt or 0)) then latest = run end
    end
    if latest and ns.onDungeonSummary then ns.onDungeonSummary(latest)
    else ns.message(ns.L and ns.L("No saved dungeon result yet.") or "No saved dungeon result yet.") end
  elseif action == "check" then check()
  elseif action == "carry" then
    local choice = string.lower(args[2] or "")
    if choice == "on" then d.carryGroupRuns = nil elseif choice == "off" then d.carryGroupRuns = false end
    ns.message(dungeon.carryOn() and L("Your companion carries the runs of players in your group: on.") or L("Your companion carries the runs of players in your group: off."))
    -- (9.3.2) The same words also reach the records module (status, its own switch, the officer switch), here and in Guilded Dungeons.
    local records = ns.commandHandlers and ns.commandHandlers["carry"]
    if records then pcall(records, { args[2], args[3] }) end
  elseif action == "start" then
    if not d.current then ns.message(L("Not in a tracked dungeon run.")) return end
    if not canControl() then ns.message(L("Only the group leader or an officer can do that.")) return end
    activate(nil, "manual")
  elseif action == "complete" then
    if not canControl() then ns.message(L("Only the group leader or an officer can do that.")) return end
    finish("COMPLETED", "manual")
  elseif action == "abandon" then
    if not canControl() then ns.message(L("Only the group leader or an officer can do that.")) return end
    finish("ABANDONED", "manual")
  else
    ns.message(L("/guilded dungeon status | results | start | complete | abandon | check | carry on|off"))
  end
end
ns.commandHandlers["dungeon"] = function(args)
  local ok, err = pcall(handleDungeonCommand, args or {})
  if not ok then
    -- A failure is said, never swallowed: the member sees it and the diagnostics keep it.
    if ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "dungeon command: " .. tostring(err)) end
    ns.message(L("The dungeon command failed. /guilded diag shows the details."))
  end
  pcall(dungeon.noteOtherAddonVersion, true)
end
-- (9.1.3) /gdungeons and /gdg answer with Guilded alone (without them WoW says the command does not exist, in
-- the client's language). The standalone Guilded Dungeons addon loads after this one and takes them over.
if not ns.standalone and SLASH_GUILDEDDUNGEONS1 == nil then
  SLASH_GUILDEDDUNGEONS1 = "/gdungeons"
  SLASH_GUILDEDDUNGEONS2 = "/gdg"
  SlashCmdList["GUILDEDDUNGEONS"] = function(text)
    local args = {}
    for word in string.gmatch(text or "", "%S+") do args[#args + 1] = word end
    local action = string.lower(args[1] or "")
    if action == "" and ns.dungeonScorePanel then
      ns.dungeonScorePanel.openOrSay("run") -- /gdg alone opens the window (or says why not)
    elseif (action == "score" or action == "lang") and ns.commandHandlers[action] then
      table.remove(args, 1)
      ns.commandHandlers[action](args)
    else
      ns.commandHandlers["dungeon"](args)
    end
  end
end
-- /guilded dungeons opens the dungeons window (/guilded dungeon is the run commands).
ns.commandHandlers["dungeons"] = function()
  if ns.dungeonScorePanel and ns.dungeonScorePanel.openOrSay then ns.dungeonScorePanel.openOrSay("run")
  else ns.message(L("The dungeons window is not available.")) end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded dungeons - open the dungeons window")
table.insert(ns.commandHelp, "/guilded dungeon status | results | start | complete | abandon | check - dungeon runs")

local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "PLAYER_LOGOUT", "PLAYER_ENTERING_WORLD", "ZONE_CHANGED_NEW_AREA", "GROUP_ROSTER_UPDATE",
  "PLAYER_REGEN_DISABLED", "PLAYER_REGEN_ENABLED", "ENCOUNTER_END", "PLAYER_DEAD", "CHAT_MSG_ADDON", "GUILD_ROSTER_UPDATE" }) do
  compat.registerEvent(frame, event)
end
compat.registerEvent(frame, "BOSS_KILL", true)
compat.registerEvent(frame, "ENCOUNTER_START", true)
compat.registerEvent(frame, "CHALLENGE_MODE_START", true)
compat.registerEvent(frame, "CHALLENGE_MODE_RESET", true)
compat.registerEvent(frame, "CHALLENGE_MODE_COMPLETED", true)
-- (9.5.12) Timed like Guilded's main handler (Core.lua): a slow event is kept quietly in /guilded diag with its name (and the kind
-- of dungeon message), and an error says which event it came from, so a "script ran too long" names its cause next time.
local SLOW_HANDLER_MS = 50
local function eventLabel(event, ...)
  local label = tostring(event)
  if event == "CHAT_MSG_ADDON" then
    local _, text = ...
    if type(text) == "string" and not (ns.isSecret and ns.isSecret(text)) then label = label .. " " .. string.sub(string.match(text, "^[^|]*") or "", 1, 14) end
  end
  return label
end
frame:SetScript("OnEvent", function(self, event, ...)
  if ns.moduleActive and not ns.moduleActive("dungeon") then return end -- /guilded modules
  local started = debugprofilestop and debugprofilestop()
  local ok, err = pcall(onEvent, self, event, ...)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded dungeon (" .. eventLabel(event, ...) .. "): " .. tostring(err)) end
  if started and ns.logDiagnostic then
    local elapsed = debugprofilestop() - started
    if elapsed >= SLOW_HANDLER_MS then pcall(ns.logDiagnostic, "SLOW", string.format("dungeon %s took %.0f ms", eventLabel(event, ...), elapsed)) end
  end
end)

-- Presence time and the abandon check, every 30 seconds while a run exists.
if C_Timer and C_Timer.NewTicker then
  C_Timer.NewTicker(TICK_SECONDS, function()
    if ns.moduleActive and not ns.moduleActive("dungeon") then return end
    local d = db()
    if d and (d.current or WING_MAPS[d.completedInstanceId or 0]) then pcall(evaluate) end
  end)
end

