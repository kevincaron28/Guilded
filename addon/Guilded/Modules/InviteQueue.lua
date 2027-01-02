-- 8.5 batch 3 (#14): the "To invite" panel for officers. Players write their full character name in the Discord
-- guild-invite channel; the officer's companion brings the waiting names into GuildedInvites (Standings.lua). Each row has
-- its own Invite button: one click runs /ginvite for that name (a secure macro button: the game refuses the invite API to addons). Nothing is invited
-- automatically, and the list never leaves this computer. The bot puts the check mark on Discord when the character
-- shows up in a roster upload; the panel also hides names that are already in the guild.
-- 9.3: the window shows only what needs action: "To invite now", then the invitations still pending (with the time since, and
-- Invite again), then a toggle for the handled names (already in another guild, or declined). Names already in OUR guild are gone.
-- The panel's own marks (invited, handled, removed) are local to this computer: the bot is told nothing new, it still checks a
-- name off when the character shows in a roster upload.
local _, ns = ...
ns = ns or {}
local module = {}
ns.inviteQueue = module
local function L(s) return ns.L and ns.L(s) or s end
local function db() return ns.getDb and ns.getDb() end
local function nowSeconds() return (GetServerTime and GetServerTime()) or (time and time()) or 0 end
-- Guesses, not game facts (the repo has no evidence of the client's real values; confirm in a real client): how long a sent
-- invitation counts as pending, from when the officer may invite again, and how long a declined row stays in the invited
-- section. A "declined" or "expired" system message acts at once.
-- (9.3.1) PENDING was 120 s: after a slow /reload (the officer's took three minutes) every invited name was back under
-- "To invite now" and would have been invited twice. A sent invitation is now kept as pending for 30 minutes (the marks
-- are saved in GuildedDB and survive /reload and relog); "Invite again" stays available after AGAIN_SECONDS.
local PENDING_SECONDS, AGAIN_SECONDS, DECLINED_KEEP = 1800, 60, 3600
module.PENDING_SECONDS, module.AGAIN_SECONDS = PENDING_SECONDS, AGAIN_SECONDS

-- Accents folded like the bot's foldKey (invite-queue.ts): codepoint+letter pairs for Latin-1 and Latin Extended-A.
local FOLD = {}
for cp, letter in string.gmatch("192a 193a 194a 195a 196a 197a 199c 200e 201e 202e 203e 204i 205i 206i 207i 209n 210o 211o 212o 213o 214o 216o 217u 218u 219u 220u 221y 224a 225a 226a 227a 228a 229a 231c 232e 233e 234e 235e 236i 237i 238i 239i 241n 242o 243o 244o 245o 246o 248o 249u 250u 251u 252u 253y 255y 256a 257a 258a 259a 260a 261a 262c 263c 264c 265c 266c 267c 268c 269c 270d 271d 272d 273d 274e 275e 276e 277e 278e 279e 280e 281e 282e 283e 284g 285g 286g 287g 288g 289g 290g 291g 292h 293h 296i 297i 298i 299i 300i 301i 302i 303i 304i 305i 308j 309j 310k 311k 313l 314l 315l 316l 317l 318l 321l 322l 323n 324n 325n 326n 327n 328n 332o 333o 334o 335o 336o 337o 340r 341r 342r 343r 344r 345r 346s 347s 348s 349s 350s 351s 352s 353s 354t 355t 356t 357t 360u 361u 362u 363u 364u 365u 366u 367u 368u 369u 370u 371u 372w 373w 374y 375y 376y 377z 378z 379z 380z 381z 382z", "(%d+)(%a)") do FOLD[tonumber(cp)] = letter end
local LOWER = {}
for cp, low in string.gmatch("198:230 208:240 222:254 294:295 306:307 319:320 330:331 338:339 358:359", "(%d+):(%d+)") do LOWER[tonumber(cp)] = tonumber(low) end
local function key(name)
  local text = string.gsub(tostring(name or ""), "([\195-\197])([\128-\191])", function(a, b)
    local cp = (string.byte(a) - 192) * 64 + string.byte(b) - 128
    if FOLD[cp] then return FOLD[cp] end
    local low = LOWER[cp]
    if low then return string.char(192 + math.floor(low / 64), 128 + low % 64) end
  end)
  return string.lower((string.gsub(text, "%s+", " ")))
end
module.foldKey = key

-- What the game answered to /ginvite, per name (English strings of the game's own messages; the client's
-- localized global strings are used when it has them): notfound, inguild, already (invited), declined, joined.
local function fmtPattern(fmt)
  if type(fmt) ~= "string" then return nil end
  -- (9.3.3) Positional forms ("%1$s", "%2$d", as in some clients' strings) read like the plain ones.
  local p = string.gsub(fmt, "%%%d+%$([sd])", "%%%1")
  p = string.gsub(p, "[%^%$%(%)%.%[%]%*%+%-%?]", "%%%0")
  p = string.gsub(p, "%%s", "(.+)")
  p = string.gsub(p, "%%d", "(%%d+)")
  return "^" .. p .. "$"
end
local ANSWERS = {
  { "notfound", "ERR_GUILD_PLAYER_NOT_FOUND_S", "Player %s not found." },
  { "notfound", "ERR_CHAT_PLAYER_NOT_FOUND_S", "No player named '%s' is currently playing." },
  { "inguild", "ERR_ALREADY_IN_GUILD_S", "%s is already in a guild." },
  { "already", "ERR_ALREADY_INVITED_TO_GUILD_S", "%s has already been invited to a guild." },
  { "declined", "ERR_GUILD_DECLINE_S", "%s declines your guild invitation." },
  { "joined", "ERR_GUILD_JOIN_S", "%s has joined the guild." },
  { "ignored", "ERR_IGNORING_YOU_S", "%s is ignoring you." },
  { "sent", "ERR_GUILD_INVITE_S", "You have invited %s to join your guild." },
  { "expired", "ERR_GUILD_INVITE_EXPIRED_S", "The guild invitation to %s has expired." }
}
-- Outcomes the game words without the player's name ("Your guild is full."): they belong to the name just clicked.
local UNNAMED = { { "full", "ERR_GUILD_ROSTER_FULL", "Your guild is full." } }
local patterns
local function answerPatterns()
  if patterns then return patterns end
  patterns = {}
  for _, entry in ipairs(ANSWERS) do
    local fmt = _G[entry[2]] or entry[3]
    local pat = fmtPattern(fmt)
    if pat then patterns[#patterns + 1] = { entry[1], pat } end
    local en = fmtPattern(entry[3])
    if en and en ~= pat then patterns[#patterns + 1] = { entry[1], en } end
  end
  return patterns
end

local function officer() return ns.isOfficer and ns.isOfficer() end

-- "first last-realm" -> "first last", "realm". Only a dash after a complete first+last pair can be a realm; the same
-- rule as the bot (invite-queue.ts knownRealms/stripRealm): a hyphenated surname is not a realm.
local function splitRealm(folded)
  local pos = string.find(folded, "%-[^%-]*$")
  if not pos then return folded, nil end
  local base, suffix = string.sub(folded, 1, pos - 1), string.sub(folded, pos + 1)
  if suffix == "" or string.find(suffix, "%s") or not string.find(base, ".+ .+") then return folded, nil end
  return base, suffix
end

-- The guild's names without their realm, and the realms in use (a suffix at least two names carry and half or more do).
local function guildKeys()
  local names, keys, counts, realms = {}, {}, {}, {}
  if not (GetNumGuildMembers and GetGuildRosterInfo) then return keys, realms end
  local total = select(1, GetNumGuildMembers()) or 0
  for i = 1, total do
    local ok, name = pcall(GetGuildRosterInfo, i)
    if ok and type(name) == "string" then names[#names + 1] = key(name) end
  end
  for _, n in ipairs(names) do
    local _, suffix = splitRealm(n)
    if suffix then counts[suffix] = (counts[suffix] or 0) + 1 end
  end
  for suffix, count in pairs(counts) do
    if count >= 2 and count * 2 >= #names then realms[suffix] = true end
  end
  for _, n in ipairs(names) do
    local base, suffix = splitRealm(n)
    keys[(suffix and realms[suffix]) and base or n] = true
  end
  return keys, realms
end
module.splitRealm = splitRealm

-- A request posted with its realm ("Anna Smith-Realm") is clicked as "Anna Smith" (the Invite button drops the realm) and the game
-- answers with whichever form it likes, so a mark is looked up under the key as posted first, then without the realm (the same
-- rule as splitRealm: a hyphenated surname is only a realm when a full first+last pair stands before the dash).
local function markOf(tbl, k)
  if type(tbl) ~= "table" or not k then return nil end
  if tbl[k] ~= nil then return tbl[k], k end
  local base, suffix = splitRealm(k)
  if suffix and tbl[base] ~= nil then return tbl[base], base end
  return nil
end
-- An answer ("already in a guild", "joined") belongs to the post it followed; a newer post of the name is a new request.
local ANSWER_KEEP = 86400
local function answerStale(answer, row, at)
  if type(answer.postAt) == "string" and type(row.at) == "string" then return row.at > answer.postAt end
  return (at - (answer.at or 0)) >= ANSWER_KEEP
end
local function postTimeOf(k)
  local base, suffix = splitRealm(k)
  for _, row in ipairs((type(_G.GuildedInvites) == "table" and _G.GuildedInvites.names) or {}) do
    local rk = type(row) == "table" and type(row.name) == "string" and key(row.name)
    if rk and (rk == k or (suffix and rk == base) or select(1, splitRealm(rk)) == k) then return row.at end
  end
end

-- (9.3.5) What the bot needs to expire old requests: per request id (the bot sends it with each waiting name),
-- GuildedDB.inviteReports[id] = { sent = invites sent, state = the game's last answer (declined, inguild, notfound), removed, at }.
-- The companion uploads it; the bot counts invites, shows the answer to every officer and closes a request an officer removed.
local REPORT_STATES = { declined = true, inguild = true, notfound = true }
local MAX_REPORTS = 60
local function rowOf(k)
  local base, suffix = splitRealm(k)
  for _, row in ipairs((type(_G.GuildedInvites) == "table" and _G.GuildedInvites.names) or {}) do
    local rk = type(row) == "table" and type(row.name) == "string" and key(row.name)
    if rk and (rk == k or (suffix and rk == base) or select(1, splitRealm(rk)) == k) then return row end
  end
end
local function reportFor(k, kind)
  local row = rowOf(k)
  local d = db()
  if not (row and d and type(row.id) == "string" and row.id ~= "") then return end
  d.inviteReports = type(d.inviteReports) == "table" and d.inviteReports or {}
  local r = d.inviteReports[row.id] or {}
  local known = math.max(tonumber(r.sent) or 0, tonumber(row.sent) or 0)
  if kind == "sent" then
    -- Follows the bot's own count (another officer may have invited too), then counts this invite.
    r.sent = known + 1
    r.state = nil
  elseif kind == "removed" then
    r.sent = known; r.removed = true
  elseif REPORT_STATES[kind] then
    r.sent = known; r.state = kind
  else return end
  r.at = nowSeconds()
  d.inviteReports[row.id] = r
  -- Only the newest few are kept (the upload carries at most MAX_REPORTS).
  local n, oldest, oldestId = 0, nil, nil
  for id, v in pairs(d.inviteReports) do
    n = n + 1
    local at = type(v) == "table" and tonumber(v.at) or 0
    if not oldest or at < oldest then oldest, oldestId = at, id end
  end
  if n > MAX_REPORTS and oldestId then d.inviteReports[oldestId] = nil end
end
module.reportFor = reportFor

-- Waiting names in three groups (9.3): `todo` (still to invite, oldest first; a name the game could not find stays here with
-- its Remove button), `invited` (the line was copied or sent less than PENDING_SECONDS ago and the player has not joined, or
-- the player declined: the officer may invite again), and `handled` (already in another guild). A name already in OUR guild is
-- gone from all three. One row per name. Each item: { name, at, sent (seconds since the invite), state, copied (not yet confirmed
-- by a game message), again (the Invite again button shows) }.
local function classify(item)
  if item.state == "notfound" then return "todo" end
  if item.state == "inguild" then return "handled" end
  if item.sent then return "invited" end
  return "todo"
end
-- 9.4: names on the officers' do-not-invite list (GuildedDni, written only into an officer's feed: names, no reason).
-- A name matches with or without its realm. Plain frames only; nothing here is a protected call.
local function dniSet()
  local set, data = {}, _G.GuildedDni
  if type(data) ~= "table" or type(data.names) ~= "table" then return set end
  for _, name in ipairs(data.names) do
    if type(name) == "string" and name ~= "" then
      local k = key(name)
      local base = splitRealm(k)
      set[k] = true; set[base] = true
    end
  end
  return set
end
-- Is this name on the officers' do-not-invite list (only an officer's feed holds it)?
function module.onDoNotInvite(name)
  if type(name) ~= "string" or name == "" then return false end
  local k = key(name)
  return dniSet()[k] == true or dniSet()[(splitRealm(k))] == true
end
function module.sections()
  if not officer() then return nil, L("Current officer access is required.") end
  local out = { todo = {}, invited = {}, handled = {} }
  local data = _G.GuildedInvites
  if type(data) ~= "table" or type(data.names) ~= "table" then return out end
  local inGuild, realms = guildKeys()
  local dni = dniSet()
  local d, at, seen = db() or {}, nowSeconds(), {}
  d.inviteSent = type(d.inviteSent) == "table" and d.inviteSent or {}
  d.inviteState = type(d.inviteState) == "table" and d.inviteState or {}
  d.inviteRemoved = type(d.inviteRemoved) == "table" and d.inviteRemoved or {}
  for _, row in ipairs(data.names) do
    local k = type(row) == "table" and type(row.name) == "string" and key(row.name)
    -- A request typed with its realm ("Anna Smith-RealmName") is checked without it too.
    local base, suffix = splitRealm(k or "")
    local joined = k and (inGuild[k] or (suffix and realms[suffix] and inGuild[base]))
    if k and row.name ~= "" and not joined and not seen[k] then
      local sent = markOf(d.inviteSent, k)
      local answer = markOf(d.inviteState, k)
      -- A row the officer removed stays gone until the requester posts the name again (a newer post).
      local removed = markOf(d.inviteRemoved, k)
      local hidden = removed and (type(row.at) ~= "string" or type(removed.postAt) ~= "string" or row.at <= removed.postAt)
      -- "Joined" and "already in a guild" belong to the post they followed: a newer post (or a day later) starts over.
      if answer and (answer.state == "joined" or answer.state == "inguild") and answerStale(answer, row, at) then answer = nil end
      if not hidden and not (answer and answer.state == "joined") then
        seen[k] = true
        -- An answer only counts for the click it followed.
        if answer and sent and answer.at < sent then answer = nil end
        -- "Already invited" means the invitation is pending: it counts from the game's answer.
        local since = sent or (answer and answer.state == "already" and answer.at) or nil
        local pending = since and (at - since) < PENDING_SECONDS and (at - since) or nil
        local state = answer and answer.state or nil
        if state == "already" and not pending then state = nil end
        if state == "sent" and not pending then state = nil end
        if state == "expired" then state = nil; pending = nil end
        -- A declined row stays in the invited section (the officer may be asked to try again) for DECLINED_KEEP seconds.
        if state == "declined" then
          if (at - answer.at) < DECLINED_KEEP then pending = at - answer.at else state = nil end
        end
        local item = { name = row.name, at = row.at, sent = pending, state = state, id = row.id, botSent = tonumber(row.sent), botState = type(row.state) == "string" and row.state or nil }
        item.dni = dni[k] or dni[base] or nil
        item.copied = pending ~= nil and state == nil
        item.again = pending ~= nil and (state == "declined" or pending >= AGAIN_SECONDS)
        local list = out[classify(item)]
        list[#list + 1] = item
      end
    end
  end
  -- The oldest invitation (closest to expiring) first.
  table.sort(out.invited, function(x, y) return x.sent > y.sent end)
  -- (9.3.5) Fresh requests first: an old one is likely a person who changed their mind. Rows without a readable date keep the bot's order.
  local iso = ns.util and ns.util.isoEpoch
  if iso then
    local order = {}
    for i, item in ipairs(out.todo) do order[item] = i end
    table.sort(out.todo, function(x, y)
      -- By whole day: requests from the same day keep the bot's order (oldest first).
      local a, b = iso(x.at), iso(y.at)
      if a and b then a, b = math.floor(a / 86400), math.floor(b / 86400) end
      if a and b and a ~= b then return a > b end
      return order[x] < order[y]
    end)
  end
  return out
end
-- What still needs an invite now.
function module.list()
  local sections, err = module.sections()
  if not sections then return nil, err end
  return sections.todo
end

-- The Invite button shows "/ginvite First Last" in the copy box (util.inviteButton) for the officer to paste in chat: the
-- guild invite API and macro buttons are both refused on WoW Forever. This only checks the officer's rank.
function module.canInvite()
  if not officer() then return false, L("Current officer access is required.") end
  if CanGuildInvite and not CanGuildInvite() then return false, L("Your rank cannot invite to the guild.") end
  return true
end

-- Called after the Invite button's click (the line is in the copy box, not sent yet). Remembers the click so the row
-- shows "(invited)"; the game prints its own error when the name is wrong. util.inviteButton says what to do in chat.
function module.markInvited(name)
  if type(name) ~= "string" or name == "" or name:find("%c") then return false, L("Unknown or ambiguous character.") end
  local d = db()
  if d then d.inviteSent = type(d.inviteSent) == "table" and d.inviteSent or {}; d.inviteSent[key(name)] = nowSeconds() end
  if d and d.inviteState then d.inviteState[key(name)] = nil end
  module.clickedAt = (GetTime and GetTime()) or 0
  module.clickedName = name
  module.clickedKey = key(name)
  module.captured = 0
  return true, L("Click Invite on a row, then Ctrl+C, paste it in your chat box (Ctrl+V) and press Enter.")
end

-- The game's reply to a /ginvite: shown on the row in place of "(invited)".
-- (9.3.1) What WoW Forever prints after a pasted /ginvite is not known yet. For 10 seconds after an Invite click the system
-- and error lines nothing here recognised are written to the diagnostics (/guilded diag), at most 12 per click, 120
-- characters each. Nothing is shown to members; row feedback waits for that capture.
-- (9.3.2) Only a line that names the player just clicked is kept, and it goes to GuildedDB.inviteReplies, never to the
-- diagnostics: guild and friend "has come online" / "has gone offline" lines used to be saved as problems and printed in red.
-- Online and offline lines are never kept, whoever they name.
local CAPTURE_SECONDS, CAPTURE_MAX = 10, 12
local function presenceLine(text)
  for _, g in ipairs({ "ERR_FRIEND_ONLINE_SS", "ERR_FRIEND_OFFLINE_S" }) do
    local pat = fmtPattern(_G[g])
    if pat and string.match(text, (string.gsub(pat, "%(%.%+%)", "%%S.-"))) then return true end
  end
  local low = string.lower(text)
  return string.find(low, "has come online", 1, true) ~= nil or string.find(low, "has gone offline", 1, true) ~= nil
    or string.find(low, "est maintenant en ligne", 1, true) ~= nil or string.find(low, "s'est d\195\169connect", 1, true) ~= nil
    or string.find(low, "vient de se connecter", 1, true) ~= nil or string.find(low, "vient de se d\195\169connecter", 1, true) ~= nil
    -- (9.3.3) German and Spanish clients, for when their global strings are missing.
    or string.find(low, "ist jetzt online", 1, true) ~= nil or string.find(low, "ist jetzt offline", 1, true) ~= nil
    or string.find(low, "se ha conectado", 1, true) ~= nil or string.find(low, "se ha desconectado", 1, true) ~= nil
end
-- (9.3.3) Whether the folded line names the folded player as a whole name: "ann lee" is found in "ann lee has..." or
-- "[ann lee-realm]", never inside "joann lee". A letter, a digit or an accented letter (any byte from 128) on either
-- side means it is part of a longer name.
local function namesPlayer(foldedText, foldedName)
  if type(foldedText) ~= "string" or type(foldedName) ~= "string" or foldedName == "" then return false end
  local from = 1
  while true do
    local s, e = string.find(foldedText, foldedName, from, true)
    if not s then return false end
    local before = s > 1 and string.byte(foldedText, s - 1) or nil
    local after = string.byte(foldedText, e + 1)
    local function wordByte(b) return b ~= nil and (b >= 128 or (b >= 48 and b <= 57) or (b >= 97 and b <= 122) or (b >= 65 and b <= 90)) end
    if not wordByte(before) and not wordByte(after) then return true end
    from = s + 1
  end
end
module.namesPlayer = namesPlayer
function module.noteLine(kind, text)
  if not module.clickedAt or type(text) ~= "string" or (ns.isSecret and ns.isSecret(text)) then return end
  if not (GetTime and (GetTime() - module.clickedAt) <= CAPTURE_SECONDS) then return end
  if presenceLine(text) then return end
  if (module.captured or 0) >= CAPTURE_MAX then return end
  -- (9.3.3) System and error lines alike are kept only when they name the player just clicked.
  if not (module.clickedKey and namesPlayer(key(text), module.clickedKey)) then return end
  local d = db()
  if not d then return end
  module.captured = (module.captured or 0) + 1
  d.inviteReplies = type(d.inviteReplies) == "table" and d.inviteReplies or {}
  d.inviteReplies[#d.inviteReplies + 1] = { at = nowSeconds(), text = kind .. ": " .. string.sub(text, 1, 120) }
  while #d.inviteReplies > 20 do table.remove(d.inviteReplies, 1) end
end

function module.onSystemMessage(text)
  if type(text) ~= "string" or (ns.isSecret and ns.isSecret(text)) then return false end
  local d = db()
  if not d then return false end
  if module.clickedName and module.clickedAt and GetTime and (GetTime() - module.clickedAt) <= CAPTURE_SECONDS then
    for _, entry in ipairs(UNNAMED) do
      local pat = fmtPattern(_G[entry[2]] or entry[3])
      local en = fmtPattern(entry[3])
      if (pat and string.match(text, pat)) or (en and string.match(text, en)) then
        local k = key(module.clickedName)
        d.inviteState = type(d.inviteState) == "table" and d.inviteState or {}
        d.inviteState[k] = { state = entry[1], at = nowSeconds(), postAt = postTimeOf(k) }
        module.refresh()
        return true
      end
    end
  end
  for _, entry in ipairs(answerPatterns()) do
    local name = string.match(text, entry[2])
    if name then
      -- The name as the game wrote it, or without a realm (never cut at a hyphenated surname).
      local k = key(name)
      d.inviteState = type(d.inviteState) == "table" and d.inviteState or {}
      d.inviteSent = type(d.inviteSent) == "table" and d.inviteSent or {}
      local _, markKey = markOf(d.inviteSent, k)
      -- Only names the officer sent from this panel (or that waited in it) are tracked.
      if markKey or entry[1] == "joined" then
        k = markKey or k
        d.inviteState[k] = { state = entry[1], at = nowSeconds(), postAt = postTimeOf(k) }
        if entry[1] == "expired" then d.inviteSent[k] = nil end
        pcall(reportFor, k, entry[1])
        module.refresh()
        return true
      end
    end
  end
  return false
end

-- Remove button on a "not found" row: the row stays gone (and is never sent again) until the name is posted again.
function module.remove(name)
  local d = db()
  if not d or type(name) ~= "string" then return false end
  local k = key(name)
  local postAt
  for _, row in ipairs((type(_G.GuildedInvites) == "table" and _G.GuildedInvites.names) or {}) do
    if type(row) == "table" and type(row.name) == "string" and key(row.name) == k then postAt = row.at end
  end
  d.inviteRemoved = type(d.inviteRemoved) == "table" and d.inviteRemoved or {}
  d.inviteRemoved[k] = { at = nowSeconds(), postAt = postAt }
  pcall(reportFor, k, "removed") -- the bot closes the request, so no other officer is shown it either
  local base, suffix = splitRealm(k)
  for _, mk in ipairs(suffix and { k, base } or { k }) do
    if d.inviteSent then d.inviteSent[mk] = nil end
    if d.inviteState then d.inviteState[mk] = nil end
  end
  module.refresh()
  return true
end

local STATE_TEXT = {
  notfound = "not found: check the spelling", inguild = "already in a guild", already = "already invited",
  declined = "declined", joined = "joined", ignored = "ignoring you", full = "guild is full"
}
-- (9.3.5) Age, invites sent and status in a dim tail: "4d old, 2 sent, asked to confirm". Empty when nothing is known.
local function detailText(item)
  local parts = {}
  local iso = ns.util and ns.util.isoEpoch
  local born = iso and type(item.at) == "string" and iso(item.at)
  if born then
    local age = math.max(0, nowSeconds() - born)
    if age >= 86400 then parts[#parts + 1] = string.format(L("%dd old"), math.floor(age / 86400))
    elseif age >= 3600 then parts[#parts + 1] = string.format(L("%dh old"), math.floor(age / 3600)) end
  end
  if (item.botSent or 0) > 0 then parts[#parts + 1] = string.format(L("%d sent"), item.botSent) end
  if item.botState == "confirm" then parts[#parts + 1] = L("asked to confirm")
  elseif item.botState == "declined" and item.state ~= "declined" then parts[#parts + 1] = L("declined in game") end
  local tag = item.dni and ("  |cffff4040" .. L("Do not invite") .. "|r") or ""
  if #parts == 0 then return tag end
  return tag .. "  |cff8c96a3" .. table.concat(parts, ", ") .. "|r"
end
local function rowText(item)
  if item.state and STATE_TEXT[item.state] then return item.name .. " (" .. L(STATE_TEXT[item.state]) .. ")" .. detailText(item) end
  return item.name .. detailText(item)
end
local function agoText(seconds)
  if seconds < 60 then return L("just now") end
  return string.format(L("%d min ago"), math.floor(seconds / 60))
end

function module.text()
  local rows, err = module.list()
  if not rows then return err end
  local lines = {}
  for _, row in ipairs(rows) do
    if row.state ~= "notfound" then lines[#lines + 1] = "/ginvite " .. row.name end
  end
  if #lines == 0 then return L("Nobody is waiting for a guild invite.") end
  return table.concat(lines, "\n")
end

local window
-- (9.5.15) One scrolling list with a fixed pool of rows, reused as the list scrolls: a 400-member guild can have hundreds of
-- waiting names, and the old window drew 26 fixed rows with "+N more" and no way to reach the rest (owner report, 6 Dec 2026).
local slots = {}
module.showHandled = false
module.filter = ""
module.offset = 0 -- the first list line shown (0 = the top)
local LINE = 28 -- one list line: readable spacing between the rows and their 22 px buttons
local WHEEL_LINES = 3
local drawing = false -- our own SetVerticalScroll is not a drag of the scrollbar

local function lower(text) return string.lower(tostring(text or "")) end
local function matches(item)
  local wanted = module.filter
  if type(wanted) ~= "string" or wanted == "" then return true end
  return string.find(lower(item.name), lower(wanted), 1, true) ~= nil
end

-- What the list shows, one entry per line: section heads, rows, the handled toggle and short notes. The search keeps only
-- the rows whose name contains it; the section counts stay the full counts.
function module.entries(sections)
  local out = {}
  local function add(entry) out[#out + 1] = entry end
  local function rows(group, list)
    local n = 0
    for _, item in ipairs(list) do
      if matches(item) then add({ kind = "row", group = group, item = item }); n = n + 1 end
    end
    return n
  end
  local nothing = L("No name matches the search.")
  add({ kind = "head", text = string.format(L("To invite now (%d)"), #sections.todo) })
  if #sections.todo == 0 then add({ kind = "note", text = L("Nobody to invite right now.") })
  elseif rows("todo", sections.todo) == 0 then add({ kind = "note", text = nothing }) end
  if #sections.invited > 0 then
    add({ kind = "head", dim = true, text = string.format(L("Invited, waiting for them to accept (%d)"), #sections.invited) })
    if rows("invited", sections.invited) == 0 then add({ kind = "note", text = nothing }) end
  end
  if #sections.handled > 0 then
    add({ kind = "toggle", text = string.format(L(module.showHandled and "Hide handled (%d)" or "Show handled (%d)"), #sections.handled) })
    if module.showHandled and rows("handled", sections.handled) == 0 then add({ kind = "note", text = nothing }) end
  end
  return out
end

local function screenHeight()
  local screen = UIParent and UIParent.GetHeight and UIParent:GetHeight()
  if type(screen) ~= "number" or screen < 300 then screen = 768 end
  return screen
end
-- The window's tallest height: at most 560, and never more than 85% of the screen, so it always fits.
function module.windowHeight()
  return math.floor(math.min(560, screenHeight() * 0.85))
end
local TOP, BOTTOM = 92, 70 -- the list sits between the search box and the help lines (two lines of help, one of list age)
function module.visibleLines(height)
  return math.max(4, math.floor(((height or module.windowHeight()) - TOP - BOTTOM) / LINE))
end

-- As tall as its list (SP7, 26 December 2026): it kept its full height with nobody waiting. Four lines at least, the tallest height at most.
function module.fitHeight(lines)
  local rows = math.max(4, math.min(math.floor(tonumber(lines) or 0), module.visibleLines()))
  return math.min(module.windowHeight(), TOP + BOTTOM + rows * LINE)
end
-- The top left corner stays where it is, so the search box and the first row never move under the mouse.
local function fitWindow(lines)
  local height = module.fitHeight(lines)
  if window.fitted == height then return end
  local left, top = window.GetLeft and window:GetLeft(), window.GetTop and window:GetTop()
  if window.fitted and type(left) == "number" and type(top) == "number" and window.ClearAllPoints then
    window:ClearAllPoints(); window:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", left, top)
  end
  window.fitted = height; window:SetHeight(height)
  window.visible = module.visibleLines(height)
end

local function clampOffset(total)
  local most = math.max(0, total - (window and window.visible or module.visibleLines()))
  local offset = math.floor(tonumber(module.offset) or 0)
  module.offset = math.max(0, math.min(most, offset))
  return module.offset
end

local function rowNote(item, group)
  if group ~= "invited" then return rowText(item) end
  local note
  if item.state == "declined" then note = L("declined")
  elseif item.copied then note = string.format(L("copied %s, waiting"), agoText(item.sent or 0))
  else note = string.format(L("invited %s"), agoText(item.sent or 0)) end
  return item.name .. "  |cff8c96a3" .. note .. "|r" .. detailText(item)
end

-- Draws the lines from module.offset into the row pool. Every slot is placed at its line inside the scroll child, so the
-- scroll frame clips what is out of view and its scrollbar matches the whole list.
local function drawLines(entries)
  local total = #entries
  -- Typing in the search box keeps the height: a window that jumps at every letter is worse than an empty line.
  if module.filter == "" or not window.fitted then fitWindow(total) end
  local first = clampOffset(total)
  if window.child and window.child.SetHeight then window.child:SetHeight(math.max(LINE, total * LINE)) end
  for i, slot in ipairs(slots) do
    local index = first + i
    local entry = entries[index]
    local y = -(index - 1) * LINE
    slot.item, slot.entry = nil, entry
    slot.label:ClearAllPoints(); slot.label:SetPoint("TOPLEFT", window.child, "TOPLEFT", 6, y - 6)
    slot.button:Hide(); slot.button.setInvite(nil); slot.remove:Hide(); slot.toggle:Hide()
    if slot.highlight then slot.highlight:Hide() end
    if not entry then
      slot.label:SetText(""); slot.label:Hide()
    elseif entry.kind == "head" or entry.kind == "note" then
      slot.label:SetText(entry.text); slot.label:Show()
      if entry.kind == "head" and not entry.dim then slot.label:SetTextColor(1, 0.82, 0)
      else slot.label:SetTextColor(0.65, 0.7, 0.76) end
    elseif entry.kind == "toggle" then
      slot.label:SetText(""); slot.label:Hide()
      slot.toggle:ClearAllPoints(); slot.toggle:SetPoint("TOPLEFT", window.child, "TOPLEFT", 2, y - 3)
      slot.toggle:SetText(entry.text); slot.toggle:Show()
    else
      local item, group = entry.item, entry.group
      slot.item = item
      slot.label:SetText(rowNote(item, group)); slot.label:Show()
      if group == "todo" then slot.label:SetTextColor(1, 1, 1) else slot.label:SetTextColor(0.65, 0.7, 0.76) end
      local function at(region, x) region:ClearAllPoints(); region:SetPoint("TOPLEFT", window.child, "TOPLEFT", x, y - 3) end
      -- (9.3.5) A small Remove sits beside every row that is not handled: the bot closes the request.
      if group == "invited" and not item.again then
        at(slot.remove, 334); slot.remove:Show()
      elseif group ~= "handled" and item.state ~= "notfound" then
        at(slot.button, 248); slot.button:SetText(L(group == "invited" and "Invite again" or "Invite"))
        slot.button.setInvite(item.name); slot.button:Show()
        at(slot.remove, 334); slot.remove:Show()
      elseif group ~= "handled" then
        at(slot.remove, 334); slot.remove:Show()
      end
      if slot.highlight and group == "todo" and module.selected and key(item.name) == module.selected then
        slot.highlight:ClearAllPoints(); slot.highlight:SetPoint("TOPLEFT", window.child, "TOPLEFT", 0, y - 1); slot.highlight:Show()
      end
    end
  end
  if window.scroll and window.scroll.SetVerticalScroll then
    drawing = true
    pcall(window.scroll.SetVerticalScroll, window.scroll, first * LINE)
    drawing = false
  end
  if window.count then
    local rows = 0
    for _, entry in ipairs(entries) do if entry.kind == "row" then rows = rows + 1 end end
    local searching = type(module.filter) == "string" and module.filter ~= ""
    window.count:SetText(searching and string.format(L("%d found"), rows) or "")
  end
end

-- The window shows only what needs action: "To invite now (N)" first, then the dimmer pending invitations, then a
-- small toggle for the handled names. The first name still to invite is highlighted.
local function refreshNow()
  if not window then return end
  local sections, err = module.sections()
  if not sections then window.status:SetText(tostring(err)); return end
  local todo = sections.todo
  local first
  for _, item in ipairs(todo) do if item.state ~= "notfound" then first = item; break end end
  module.selected = first and key(first.name) or nil
  do
    local fetched = type(_G.GuildedInvites) == "table" and _G.GuildedInvites.fetchedAt
    local whenText = ns.util and ns.util.whenText
    local when = type(fetched) == "string" and fetched ~= "" and whenText and whenText(fetched) or nil
    window.listAge:SetText(type(when) == "string" and string.format(L("List from %s. Reload after the companion syncs."), when) or "")
  end
  local flagged = {}
  for _, item in ipairs(todo) do if item.dni then flagged[#flagged + 1] = item.name end end
  local hintText = first and L("Click Invite on a row, then Ctrl+C, paste it in your chat box (Ctrl+V) and press Enter.") or ""
  -- (9.4) Officers only: a waiting name on the do-not-invite list is named in red above the rows.
  if #flagged > 0 then hintText = "|cffff4040" .. L("On the do-not-invite list") .. ": " .. table.concat(flagged, ", ", 1, math.min(#flagged, 3)) .. "|r" .. string.char(10) .. hintText end
  window.status:SetText(hintText)
  -- The marks are per officer: say so plainly (nothing is shared between officers' computers).
  window.help:SetText(L("Marks stay on this computer: another officer may invite the same names."))
  window.sections = sections
  window.entries = module.entries(sections)
  drawLines(window.entries)
end
-- Scrolling and searching redraw from the sections the last refresh read: no rebuild of the whole list per wheel notch.
local function redraw()
  if not window then return end
  if not window.sections then refreshNow(); return end
  window.entries = module.entries(window.sections)
  drawLines(window.entries)
end

-- Rows and labels change together, out of combat (kept from the secure-button days; plain buttons would allow more).
function module.refresh()
  if not window then return end
  if ns.util and ns.util.afterCombat then ns.util.afterCombat("inviteQueue.refresh", refreshNow, true) else refreshNow() end
end

-- Scrolls by whole lines (the mouse wheel: 3 lines a notch, up is a positive delta) and redraws the rows.
function module.scroll(lines)
  if not window then return end
  module.offset = (tonumber(module.offset) or 0) + (tonumber(lines) or 0)
  redraw()
end
-- The search box: rows whose name contains the text; a new search starts at the top.
function module.search(text)
  module.filter = type(text) == "string" and text or ""
  module.offset = 0
  redraw()
end

local build
function module.open()
  if not officer() then if ns.message then ns.message(L("Current officer access is required.")) end; return end
  if window then window:Show(); module.refresh(); return end
  -- Opened in combat, the window is built afterwards.
  if ns.util and ns.util.afterCombat then ns.util.afterCombat("inviteQueue.open", function() build() end) else build() end
end

function build()
  if window then window:Show(); module.refresh(); return end
  local f = CreateFrame("Frame", "GuildedInviteQueuePanel", UIParent, "BasicFrameTemplateWithInset")
  ns.skinned("frame", f, "dialog", { strip = true })
  local height = module.windowHeight()
  window = f; f:SetSize(440, height); f:SetPoint("CENTER"); f:SetMovable(true); f:EnableMouse(true); f:SetClampedToScreen(true)
  -- Above the action bars: in game they covered the window's lower right corner (6 December 2026), as the other Guilded windows.
  if f.SetFrameStrata then f:SetFrameStrata("DIALOG") end; if f.SetToplevel then f:SetToplevel(true) end
  f:RegisterForDrag("LeftButton"); f:SetScript("OnDragStart", f.StartMoving); f:SetScript("OnDragStop", f.StopMovingOrSizing)
  if f.TitleText then f.TitleText:SetText(L("To invite")) end
  if UISpecialFrames then table.insert(UISpecialFrames, "GuildedInviteQueuePanel") end
  local function text(font)
    local t = f:CreateFontString(nil, "OVERLAY", font or "GameFontHighlightSmall")
    t:SetWidth(400); t:SetJustifyH("LEFT"); return t
  end
  f.status = text(); f.status:SetPoint("TOPLEFT", 18, -30)
  -- Search: the list keeps only the names that contain the text.
  local search = ns.skinned("editBox", CreateFrame("EditBox", nil, f, "InputBoxTemplate"))
  search:SetSize(180, 20); search:SetPoint("TOPLEFT", 24, -64); search:SetAutoFocus(false)
  if search.SetMaxLetters then search:SetMaxLetters(48) end
  local placeholder = search:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall") -- in the box: under it, the box hid it
  placeholder:SetPoint("LEFT", search, "LEFT", 6, 0); placeholder:SetText(L("Search names"))
  search:SetScript("OnTextChanged", function(self)
    local typed = self.GetText and self:GetText() or ""
    if type(typed) ~= "string" then typed = "" end
    if typed == "" then placeholder:Show() else placeholder:Hide() end
    module.search(typed)
  end)
  search:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  search:SetScript("OnEnterPressed", function(self) self:ClearFocus() end)
  f.search, f.placeholder = search, placeholder
  f.count = text("GameFontDisableSmall"); f.count:SetWidth(180); f.count:SetPoint("LEFT", search, "RIGHT", 12, 0)
  -- The list: a scroll frame whose child is as tall as the whole list; a fixed pool of rows is placed at the lines in view.
  local scroll = ns.skinned("scrollBar", CreateFrame("ScrollFrame", "GuildedInviteQueueScroll", f, "UIPanelScrollFrameTemplate"))
  scroll:SetPoint("TOPLEFT", 12, -TOP); scroll:SetPoint("BOTTOMRIGHT", -32, BOTTOM)
  local child = CreateFrame("Frame", nil, scroll)
  child:SetSize(396, LINE); scroll:SetScrollChild(child)
  f.scroll, f.child = scroll, child
  f.visible = module.visibleLines(height)
  if scroll.EnableMouseWheel then scroll:EnableMouseWheel(true) end
  scroll:SetScript("OnMouseWheel", function(_, delta) module.scroll(-(tonumber(delta) or 0) * WHEEL_LINES) end)
  -- Dragging the scrollbar: the rows follow it, whole lines at a time.
  scroll:SetScript("OnVerticalScroll", function(self, value)
    local at = tonumber(value)
    if drawing or not at then return end
    local line = math.floor(at / LINE + 0.5)
    if line ~= module.offset then module.offset = line; redraw() end
    local bar = rawget(self, "ScrollBar") or self.ScrollBar
    if type(bar) == "table" and type(bar.SetValue) == "function" then pcall(bar.SetValue, bar, at) end
  end)
  -- The game recomputes the range a frame after the list's height changes: keep the rows' place, do not jump.
  if scroll.HookScript then
    pcall(scroll.HookScript, scroll, "OnScrollRangeChanged", function(self)
      drawing = true
      pcall(self.SetVerticalScroll, self, (tonumber(module.offset) or 0) * LINE)
      drawing = false
    end)
  end
  -- The help wraps inside the window and the footer has room for two lines of it: FR, DE and ES run longer than English.
  f.help = text("GameFontDisableSmall"); f.help:SetPoint("BOTTOMLEFT", 18, 32); f.help:SetWidth(404); f.help:SetJustifyH("LEFT")
  if f.help.SetWordWrap then f.help:SetWordWrap(true) end
  -- When the companion last wrote the waiting names, so an old list is not mistaken for a complete one.
  f.listAge = text("GameFontDisableSmall"); f.listAge:SetPoint("BOTTOMLEFT", 18, 14); f.listAge:SetWidth(404); f.listAge:SetJustifyH("LEFT")
  local function toggleHandled() module.showHandled = not module.showHandled; redraw() end
  -- One more slot than the lines in view, so a half-scrolled line is never empty.
  for index = 1, f.visible + 1 do
    local highlight = child:CreateTexture(nil, "BACKGROUND")
    if highlight.SetColorTexture then highlight:SetColorTexture(1, 0.82, 0, 0.18) end
    highlight:SetSize(392, LINE - 2); highlight:Hide()
    local label = child:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
    label:SetWidth(238); label:SetJustifyH("LEFT"); if label.SetWordWrap then label:SetWordWrap(false) end
    local slot = { label = label, highlight = highlight }
    local button = ns.util.inviteButton(child, "guild", L("Invite"), 82, 22, function(name, shown, line, direct)
      -- (9.5.1) direct: the game took the invite from the click itself, so there is no line to copy; its own answer
      -- (invited, already in a guild, unknown name) arrives in chat and is read as before.
      if direct then
        if ns.message then ns.message(string.format(L("Invited %s."), name)) end
      else
        module.hint(shown, line) -- before the mark: the clicked name still counts as waiting
      end
      module.markInvited(name)
      module.refresh()
    end)
    button.quiet = true -- one chat reminder for the whole list (module.hint), not a line per click
    button.copyNext = function(name) return module.nextCallback(name) end
    button.copyAnchor = function() return window end -- the copy box opens below this window, not on top of the rows
    button:Hide()
    local remove = ns.skinned("button", CreateFrame("Button", nil, child, "UIPanelButtonTemplate"))
    remove:SetSize(62, 22); remove:SetText(L("Remove")); remove:Hide()
    remove:SetScript("OnClick", function() if slot.item then module.remove(slot.item.name) end end)
    local toggle = ns.skinned("button", CreateFrame("Button", nil, child, "UIPanelButtonTemplate"))
    toggle:SetSize(190, 22); toggle:SetScript("OnClick", toggleHandled); toggle:Hide()
    slot.button, slot.remove, slot.toggle = button, remove, toggle
    slots[index] = slot
  end
  f:SetScript("OnShow", function() module.refresh() end)
  -- A light ticker while the window is shown (OnUpdate does not run on a hidden frame): an invitation moves from "invited" to
  -- "to invite now" when it expires, without a click or a game message.
  local waited = 0
  f:SetScript("OnUpdate", function(_, elapsed)
    waited = waited + (tonumber(elapsed) or 0)
    if waited >= 30 then waited = 0; module.refresh() end
  end)
  module.refresh()
end

-- One chat line about the invite list, not one per click: "N invites waiting" once, and again only when a name that was not
-- in the list at the last reminder shows up. The names go through the copy box one at a time (Next).
local hinted = {}
function module.hint(shown, line)
  if not shown and ns.message and line then ns.message(string.format(L("Type %s to invite them."), line)); return end
  local list = module.list()
  if not list then return end
  local waiting, fresh = {}, false
  for _, item in ipairs(list) do
    if item.state ~= "notfound" then
      waiting[#waiting + 1] = key(item.name)
      if not hinted[key(item.name)] then fresh = true end
    end
  end
  for _, k in ipairs(waiting) do hinted[k] = true end
  if not fresh or #waiting == 0 or not ns.message then return end
  if #waiting == 1 then ns.message(string.format(L("Copy %s (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter."), line or ""))
  else ns.message(string.format(L("%d invites waiting: copy each line from the box (Ctrl+C), paste it in your chat box and press Enter; Next shows the following name."), #waiting)) end
end
-- The copy box's Next button: marks the next name as copied and puts its line in the box; none left, the box closes.
function module.nextCallback(current)
  local currentKey = current and key(current)
  local list = module.list()
  local rest = 0
  for _, item in ipairs(list or {}) do if item.state ~= "notfound" and key(item.name) ~= currentKey then rest = rest + 1 end end
  if rest == 0 then return nil end
  return function()
    local items = module.list() or {}
    for _, item in ipairs(items) do
      if item.state ~= "notfound" and key(item.name) ~= module.clickedKey then
        local bare = ns.util.isForever and ns.util.isForever() and ns.util.bareName and ns.util.bareName(item.name) or item.name
        local line = ns.util.inviteMacro("guild", bare)
        if line and ns.showCopyText then
          pcall(ns.showCopyText, line, L("Copy with Ctrl+C, then paste in chat"), window, module.nextCallback(bare))
          module.markInvited(bare)
          module.refresh()
        end
        return
      end
    end
  end
end

-- A quiet reminder in chat after login (officers only): how many names wait, once per count.
local notified
function module.notify()
  if not officer() then return end
  -- Counted only once the guild roster is loaded: before that every name looks like it still needs an invite.
  if GetNumGuildMembers and (select(1, GetNumGuildMembers()) or 0) == 0 then return end
  local list = module.list()
  if not list or #list == 0 or notified == #list then return end
  notified = #list
  if ns.message then ns.infoMessage(string.format(L("%d waiting for a guild invite. Open them with /guilded invites."), #list)) end
end

local frame = CreateFrame("Frame")
pcall(frame.RegisterEvent, frame, "PLAYER_ENTERING_WORLD")
pcall(frame.RegisterEvent, frame, "CHAT_MSG_SYSTEM")
pcall(frame.RegisterEvent, frame, "UI_ERROR_MESSAGE")
pcall(frame.RegisterEvent, frame, "GUILD_ROSTER_UPDATE")
local rosterWait, rosterNotified
frame:SetScript("OnEvent", function(_, event, text, extra)
  if (event == "CHAT_MSG_SYSTEM" or event == "UI_ERROR_MESSAGE") and ns.isSecret and (ns.isSecret(text) or ns.isSecret(extra)) then return end
  if event == "CHAT_MSG_SYSTEM" then
    if officer() then
      local ok, matched = pcall(module.onSystemMessage, text)
      if not (ok and matched) then pcall(module.noteLine, "system", text) end
    end
    return
  end
  if event == "UI_ERROR_MESSAGE" then
    -- (errorType, message): the message is the second argument on current clients.
    if officer() then pcall(module.noteLine, "error", type(extra) == "string" and extra or text) end
    return
  end
  if event == "GUILD_ROSTER_UPDATE" then
    -- The roster arrives in bursts: refresh an open window (and count the waiting names once) shortly after the last one.
    if rosterWait or not officer() then return end
    local function run()
      rosterWait = false
      if window and window.IsShown and window:IsShown() then module.refresh() end
      if not rosterNotified and GetNumGuildMembers and (select(1, GetNumGuildMembers()) or 0) > 0 then rosterNotified = true; pcall(module.notify) end
    end
    if C_Timer and C_Timer.After then rosterWait = true; C_Timer.After(2, run) else run() end
    return
  end
  if C_Timer and C_Timer.After then C_Timer.After(25, function() pcall(module.notify) end) end
end)

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHelp = ns.commandHelp or {}
ns.commandHandlers.invites = function(args)
  if not officer() then
    if ns.message then ns.message(L("Officers only.")) end
    return
  end
  local sub = args and args[1] and string.lower(args[1])
  if sub == "list" then
    if ns.showCopyText then ns.showCopyText(module.text(), L("To invite")) end
  else module.open() end
end
table.insert(ns.commandHelp, { officer = true, text = "/guilded invites - officers: players waiting for a guild invite (from Discord), one click each" })
